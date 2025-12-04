import { expandGlob } from "std/fs/mod.ts";
import { parse as parseArgs } from "std/flags";
import { calculateTag, loadLexicon } from "./lib/utils.ts";
import {
  convertArray,
  convertObject,
  convertProcedure,
  convertQuery,
  convertRecord,
  convertString,
  convertToken,
} from "./lib/converters/mod.ts";
import { createI18nContext, type Locale } from "./lib/i18n.ts";

import type { OpenAPIV3_1 } from "openapi-types";

// 解析命令列參數
const args = parseArgs(Deno.args, {
  string: ["locale"],
  default: { locale: "en" },
});
const locale = args.locale as Locale;

// 初始化 i18n
const i18n = await createI18nContext(locale);
console.log(`使用語系: ${locale}`);

const entries = expandGlob("./atproto-openapi-types/lexicons/**/*.json");

const paths: OpenAPIV3_1.PathsObject = {};
const components: OpenAPIV3_1.ComponentsObject = {
  schemas: {},
  securitySchemes: {
    Bearer: {
      type: "http",
      scheme: "bearer",
    },
  },
};
const tagNames = new Set<string>();

for await (const entry of entries) {
  const doc = await loadLexicon(entry);

  const id = doc.id;
  const defs = doc.defs;

  console.info(id);
  tagNames.add(calculateTag(id));

  for (const [name, def] of Object.entries(defs)) {
    const identifier = name === "main" ? id : `${id}.${name}`;

    // We don't want public-facing docs for unspecced endpoints
    const containsUnspecced = identifier.toLowerCase().includes('unspecced') || identifier.toLowerCase().includes('.temp.');
    const containsDeprecated = def.description?.toLowerCase().startsWith('deprecated') ?? false;

    if (containsUnspecced || containsDeprecated) {
      console.log("skipping: " + identifier)
      continue;
    }

    // 使用 i18n 取得翻譯後的前綴
    const descriptionPrefix = i18n.getPrefix(id);

    switch (def.type) {
      case "array":
        components.schemas![identifier] = convertArray(id, name, def);
        break;
      case "object":
        if (id == "app.bsky.feed.defs" && name == "postView") {
          components.schemas![identifier] = {"WARNING": "Schema Docs Have Been Truncated!"};
          break;
        }
        components.schemas![identifier] = convertObject(id, name, def, i18n);
        break;
      case "procedure": {
        const post = await convertProcedure(id, name, def, i18n);

        if (post) {
          // 使用翻譯後的 description
          const translatedDesc = i18n.translate(id, "main", undefined, def.description);
          if (descriptionPrefix) {
            if (translatedDesc) {
              post.description = descriptionPrefix + "\n\n" + translatedDesc;
            } else {
              post.description = descriptionPrefix;
            }
          }
          // @ts-ignore FIXME: Also confused about ArraySchemaObject
          paths[`/xrpc/${id}`] = { post };
        }
        break;
      }
      case "query": {
        const get = await convertQuery(id, name, def, i18n);

        if (get) {
          // 使用翻譯後的 description
          const translatedDesc = i18n.translate(id, "main", undefined, def.description);
          if (descriptionPrefix) {
            if (translatedDesc) {
              get.description = descriptionPrefix + "\n\n" + translatedDesc;
            } else {
              get.description = descriptionPrefix;
            }
          }
          // @ts-ignore FIXME: Also confused about ArraySchemaObject
          paths[`/xrpc/${id}`] = { get };
        }
        break;
      }
      case "record":
        components.schemas![identifier] = convertRecord(id, name, def);
        break;
      case "string":
        components.schemas![identifier] = convertString(id, name, def);
        break;
      case "subscription":
        // No way to represent this in OpenAPI
        break;
      case "token":
        components.schemas![identifier] = convertToken(id, name, def);
        break;
      default:
        throw new Error(`Unknown type: ${def.type}`);
    }
  }
}

const api: OpenAPIV3_1.Document = {
  openapi: "3.1.0",
  info: {
    title: "AT Protocol XRPC API",
    summary:
      "Conversion of AT Protocol's lexicons to OpenAPI's schema format.",
    description: "This section contains HTTP API reference docs for Bluesky and AT Protocol lexicons. Generate a bearer token to test API calls directly from the docs.",
    version: "0.0.0", // This will be a living document for now, so no versioning yet
  },
  servers: [],
  paths,
  components,
  tags: Array.from(tagNames).map((name) => ({ name })),
};

Deno.writeTextFile("./atproto-openapi-types/spec/api.json", JSON.stringify(api, null, 2) + "\n");
