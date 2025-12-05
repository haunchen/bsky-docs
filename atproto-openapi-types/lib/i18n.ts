/**
 * 翻譯工具模組
 * 提供 Lexicon ID 為 key 的翻譯注入功能
 */

// 支援的語系
export type Locale = "en" | "zh-TW";

// Translation key 的結構類型
export type TranslationKeyType = "main" | "property" | "parameter";

// 翻譯資料結構
interface LexiconTranslation {
  main?: string;
  properties?: Record<string, string>;
  parameters?: Record<string, string>;
}

// 前綴翻譯
interface PrefixTranslations {
  base: string;
  "tools.ozone": string;
  "chat.bsky": string;
  "com.atproto.admin": string;
  "com.atproto.sync": string;
  "com.atproto.repo": string;
  "com.atproto.server": string;
  "app.bsky": string;
}

// Info 翻譯
interface InfoTranslations {
  title: string;
  summary: string;
  description: string;
}

// 完整翻譯檔結構
export interface TranslationFile {
  meta: {
    locale: Locale;
    version: string;
    lastUpdated: string;
  };
  info?: InfoTranslations;
  prefixes: PrefixTranslations;
  lexicons: Record<string, LexiconTranslation>;
}

// i18n 上下文介面
export interface I18nContext {
  locale: Locale;
  translations: TranslationFile | null;
  translate: (
    lexiconId: string,
    type: TranslationKeyType,
    subKey?: string,
    fallback?: string
  ) => string | undefined;
  getPrefix: (lexiconId: string) => string;
  getInfo: () => { title: string; summary: string; description: string };
}

// 英文前綴（預設值）
const EN_PREFIXES: PrefixTranslations = {
  base: "*To learn more about calling atproto API endpoints like this one, see the [API Hosts and Auth](/docs/advanced-guides/api-directory) guide.*",
  "tools.ozone":
    "*This endpoint is part of the [Ozone moderation service](https://ozone.tools/) APIs. Requests usually require authentication, are directed to the user's PDS instance, and proxied to the Ozone instance indicated by the DID in the service proxying header. Admin authentication may also be possible, with request sent directly to the Ozone instance.*",
  "chat.bsky":
    "*This endpoint is part of the Bluesky Chat (DMs) APIs. Requests usually require authentication, are directed to the user's PDS instance, and proxied to the single central chat service by setting the appropriate service DID (`did:web:api.bsky.chat`) in the service proxying header.*",
  "com.atproto.admin":
    "*This endpoint is part of the atproto PDS management APIs. Requests usually require admin authentication and are made directly to the PDS instance.*",
  "com.atproto.sync":
    "*This endpoint is part of the atproto repository synchronization APIs. Requests usually do not require authentication, and can be made to PDS instances or Relay instances.*",
  "com.atproto.repo":
    "*This endpoint is part of the atproto PDS repository management APIs. Requests usually require authentication (unlike the `com.atproto.sync.*` endpoints), and are made directly to the user's own PDS instance.*",
  "com.atproto.server":
    "*This endpoint is part of the atproto PDS server and account management APIs. Requests often require authentication and are made directly to the user's own PDS instance.*",
  "app.bsky":
    "*This endpoint is part of the Bluesky application Lexicon APIs (`app.bsky.*`). Public endpoints which don't require authentication can be made directly against the public Bluesky AppView API: https://public.api.bsky.app. Authenticated requests are usually made to the user's PDS, with automatic service proxying. Authenticated requests can be used for both public and non-public endpoints.*",
};

/**
 * 載入翻譯檔
 */
export async function loadTranslations(
  locale: Locale
): Promise<TranslationFile | null> {
  if (locale === "en") {
    return null; // 英文不需要翻譯檔
  }

  try {
    // 使用相對於工作目錄的路徑
    const path = `./atproto-openapi-types/translations/${locale}.json`;
    const content = await Deno.readTextFile(path);
    return JSON.parse(content) as TranslationFile;
  } catch (error) {
    console.warn(`無法載入翻譯檔 ${locale}.json:`, error);
    return null;
  }
}

/**
 * 取得翻譯文字
 */
export function translate(
  translations: TranslationFile | null,
  lexiconId: string,
  type: TranslationKeyType,
  subKey?: string,
  fallback?: string
): string | undefined {
  // 無翻譯檔時直接返回 fallback
  if (!translations) {
    return fallback;
  }

  const lexicon = translations.lexicons[lexiconId];
  if (!lexicon) {
    return fallback;
  }

  let translated: string | undefined;

  switch (type) {
    case "main":
      translated = lexicon.main;
      break;
    case "property":
      translated = subKey ? lexicon.properties?.[subKey] : undefined;
      break;
    case "parameter":
      translated = subKey ? lexicon.parameters?.[subKey] : undefined;
      break;
  }

  return translated ?? fallback;
}

/**
 * 取得翻譯後的 descriptionPrefix
 */
export function getTranslatedPrefix(
  translations: TranslationFile | null,
  lexiconId: string
): string {
  const prefixes = translations?.prefixes ?? EN_PREFIXES;
  const base = prefixes.base || EN_PREFIXES.base;

  let namespacePrefix = "";

  if (lexiconId.startsWith("tools.ozone.")) {
    namespacePrefix = prefixes["tools.ozone"] || EN_PREFIXES["tools.ozone"];
  } else if (lexiconId.startsWith("chat.bsky.")) {
    namespacePrefix = prefixes["chat.bsky"] || EN_PREFIXES["chat.bsky"];
  } else if (lexiconId.startsWith("com.atproto.admin.")) {
    namespacePrefix =
      prefixes["com.atproto.admin"] || EN_PREFIXES["com.atproto.admin"];
  } else if (lexiconId.startsWith("com.atproto.sync.")) {
    namespacePrefix =
      prefixes["com.atproto.sync"] || EN_PREFIXES["com.atproto.sync"];
  } else if (lexiconId.startsWith("com.atproto.repo.")) {
    namespacePrefix =
      prefixes["com.atproto.repo"] || EN_PREFIXES["com.atproto.repo"];
  } else if (lexiconId.startsWith("com.atproto.server.")) {
    namespacePrefix =
      prefixes["com.atproto.server"] || EN_PREFIXES["com.atproto.server"];
  } else if (lexiconId.startsWith("app.bsky.")) {
    namespacePrefix = prefixes["app.bsky"] || EN_PREFIXES["app.bsky"];
  }

  if (namespacePrefix) {
    return namespacePrefix + "\n\n" + base;
  }

  return base;
}

// 英文 Info（預設值）
const EN_INFO = {
  title: "AT Protocol XRPC API",
  summary: "Conversion of AT Protocol's lexicons to OpenAPI's schema format.",
  description: "This section contains HTTP API reference docs for Bluesky and AT Protocol lexicons. Generate a bearer token to test API calls directly from the docs.",
};

/**
 * 建立 i18n 上下文
 */
export async function createI18nContext(locale: Locale): Promise<I18nContext> {
  const translations = await loadTranslations(locale);

  return {
    locale,
    translations,
    translate: (
      lexiconId: string,
      type: TranslationKeyType,
      subKey?: string,
      fallback?: string
    ) => translate(translations, lexiconId, type, subKey, fallback),
    getPrefix: (lexiconId: string) =>
      getTranslatedPrefix(translations, lexiconId),
    getInfo: () => translations?.info ?? EN_INFO,
  };
}
