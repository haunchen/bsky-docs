/**
 * 從 Lexicon JSON 檔案中提取所有 description
 * 生成翻譯檔模板
 *
 * 執行方式：
 * deno run --allow-read --allow-write ./atproto-openapi-types/scripts/extract-descriptions.ts
 */

import { expandGlob } from "std/fs/mod.ts";

interface LexiconTranslation {
  main?: string;
  properties?: Record<string, string>;
  parameters?: Record<string, string>;
}

interface ExtractedDescriptions {
  meta: {
    locale: string;
    version: string;
    lastUpdated: string;
    totalKeys: number;
  };
  prefixes: Record<string, string>;
  lexicons: Record<string, LexiconTranslation>;
}

// deno-lint-ignore no-explicit-any
function extractPropertiesDescriptions(properties: any): Record<string, string> | undefined {
  if (!properties) return undefined;

  const result: Record<string, string> = {};

  for (const [key, prop] of Object.entries(properties)) {
    // deno-lint-ignore no-explicit-any
    const description = (prop as any).description;
    if (description && typeof description === "string") {
      // 跳過 deprecated
      if (description.toLowerCase().includes("deprecated")) {
        continue;
      }
      result[key] = description;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

async function extractDescriptions(): Promise<ExtractedDescriptions> {
  const entries = expandGlob("./atproto-openapi-types/lexicons/**/*.json");

  const result: ExtractedDescriptions = {
    meta: {
      locale: "zh-TW",
      version: "1.0.0",
      lastUpdated: new Date().toISOString().split("T")[0],
      totalKeys: 0,
    },
    prefixes: {
      base: "",
      "tools.ozone": "",
      "chat.bsky": "",
      "com.atproto.admin": "",
      "com.atproto.sync": "",
      "com.atproto.repo": "",
      "com.atproto.server": "",
      "app.bsky": "",
    },
    lexicons: {},
  };

  let keyCount = 0;

  for await (const entry of entries) {
    const file = await Deno.readTextFile(entry.path);
    const doc = JSON.parse(file);
    const id = doc.id;

    if (!id) continue;

    for (const [defName, def] of Object.entries(doc.defs || {})) {
      const identifier = defName === "main" ? id : `${id}.${defName}`;

      // 跳過 unspecced 和 temp
      if (
        identifier.toLowerCase().includes("unspecced") ||
        identifier.toLowerCase().includes(".temp.")
      ) {
        continue;
      }

      // deno-lint-ignore no-explicit-any
      const defObj = def as any;

      // 跳過 deprecated
      if (defObj.description?.toLowerCase().startsWith("deprecated")) {
        continue;
      }

      const lexiconEntry: LexiconTranslation = {};

      // 提取主描述
      if (defObj.description) {
        lexiconEntry.main = defObj.description;
        keyCount++;
      }

      // 提取 parameters（query/procedure 的查詢參數）
      const parameters = defObj.parameters?.properties;
      if (parameters) {
        const extracted = extractPropertiesDescriptions(parameters);
        if (extracted) {
          lexiconEntry.parameters = extracted;
          keyCount += Object.keys(extracted).length;
        }
      }

      // 提取 properties（object 類型的屬性）
      // 檢查多種可能的結構
      const properties =
        defObj.properties ||
        defObj.record?.properties ||
        defObj.input?.schema?.properties ||
        defObj.output?.schema?.properties;

      if (properties) {
        const extracted = extractPropertiesDescriptions(properties);
        if (extracted) {
          lexiconEntry.properties = extracted;
          keyCount += Object.keys(extracted).length;
        }
      }

      // 只有有內容才加入
      if (Object.keys(lexiconEntry).length > 0) {
        result.lexicons[identifier] = lexiconEntry;
      }
    }
  }

  result.meta.totalKeys = keyCount;
  return result;
}

// 主程式
console.log("開始提取 description...");

const descriptions = await extractDescriptions();

// 依 lexicon ID 排序
const sortedLexicons: Record<string, LexiconTranslation> = {};
const sortedKeys = Object.keys(descriptions.lexicons).sort();
for (const key of sortedKeys) {
  sortedLexicons[key] = descriptions.lexicons[key];
}
descriptions.lexicons = sortedLexicons;

const outputPath = "./atproto-openapi-types/translations/zh-TW.template.json";
await Deno.writeTextFile(
  outputPath,
  JSON.stringify(descriptions, null, 2) + "\n"
);

console.log(`已提取 ${descriptions.meta.totalKeys} 個翻譯 key`);
console.log(`Lexicon 數量: ${Object.keys(descriptions.lexicons).length}`);
console.log(`輸出至: ${outputPath}`);
