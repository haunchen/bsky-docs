/**
 * 修復翻譯腳本
 * 識別並清理錯誤的翻譯，從進度檔中移除以便重新翻譯
 */

import * as fs from "node:fs/promises";

const OUTPUT_PATH = "./atproto-openapi-types/translations/zh-TW.json";
const TEMPLATE_PATH = "./atproto-openapi-types/translations/zh-TW.template.json";
const PROGRESS_PATH = "./atproto-openapi-types/translations/translation-progress.json";

// 錯誤模式 - 這些都是 Claude 回應但不是正確翻譯的內容
const BAD_PATTERNS = [
  "我需要看到",
  "等等，我需要",
  "我注意到",
  "我已收到",
  "我很樂意",
  "讓我為您",
  "我已準備好協助翻譯",
  "我已準備好進行翻譯",
  "我已準備好翻譯",
  "我已準備好為您翻譯",
  "我已準備好幫你翻譯",
  "我已準備好幫您翻譯",
  "我準備好了",
  "我準備好要進行翻譯",
  "我準備幫您翻譯",
  "您提供的原文",
  "請提供完整",
  "請將完整的",
  "請貼上完整",
  "請貼上要翻譯",
  "請提供英文的",
  "您能否提供完整",
  "Limit reached",
  "以下是翻譯結果",
  "翻譯如下",
  "翻譯結果為",
  "翻譯結果：",
  "如果您有更長",
  "如果您有更多",
  "如果您確實只需要",
  "不過，我注意到",
  "不過我注意到",
  "不過我發現",
  "您目前只提供了",
  "您只提供了",
  "回覧のジェネレーター", // 日文混入
  // 英文模式
  "I'd be happy to help",
  "Could you please provide",
  "I notice you've only provided",
  "However, I notice",
  "Once you share the full text",
  "I'll translate it to",
];

interface TranslationFile {
  meta: {
    locale: string;
    version: string;
    lastUpdated: string;
  };
  prefixes: Record<string, string>;
  lexicons: Record<string, {
    main?: string;
    properties?: Record<string, string>;
    parameters?: Record<string, string>;
  }>;
}

interface ProgressFile {
  completedKeys: string[];
  lastUpdated: string;
}

function isBadTranslation(text: string): boolean {
  return BAD_PATTERNS.some(pattern => text.includes(pattern));
}

async function main() {
  console.log("載入翻譯檔案...");
  const output: TranslationFile = JSON.parse(await fs.readFile(OUTPUT_PATH, "utf-8"));
  const template: TranslationFile = JSON.parse(await fs.readFile(TEMPLATE_PATH, "utf-8"));
  const progress: ProgressFile = JSON.parse(await fs.readFile(PROGRESS_PATH, "utf-8"));

  const badKeys: string[] = [];

  // 檢查 prefixes
  for (const [key, value] of Object.entries(output.prefixes)) {
    if (value && isBadTranslation(value)) {
      badKeys.push(`prefix:${key}`);
      console.log(`[prefix] ${key}`);
    }
  }

  // 檢查 lexicons
  for (const [lexiconId, lexicon] of Object.entries(output.lexicons)) {
    // 檢查 main
    if (lexicon.main && isBadTranslation(lexicon.main)) {
      badKeys.push(`lexicon:${lexiconId}:main`);
      console.log(`[main] ${lexiconId}`);
    }

    // 檢查 properties
    if (lexicon.properties) {
      for (const [propKey, value] of Object.entries(lexicon.properties)) {
        if (value && isBadTranslation(value)) {
          badKeys.push(`lexicon:${lexiconId}:property:${propKey}`);
          console.log(`[property] ${lexiconId}.${propKey}`);
        }
      }
    }

    // 檢查 parameters
    if (lexicon.parameters) {
      for (const [paramKey, value] of Object.entries(lexicon.parameters)) {
        if (value && isBadTranslation(value)) {
          badKeys.push(`lexicon:${lexiconId}:parameter:${paramKey}`);
          console.log(`[parameter] ${lexiconId}.${paramKey}`);
        }
      }
    }
  }

  console.log(`\n找到 ${badKeys.length} 個錯誤翻譯`);

  if (badKeys.length === 0) {
    console.log("沒有需要修復的翻譯！");
    return;
  }

  // 從進度檔移除錯誤的 keys
  const badKeySet = new Set(badKeys);
  const cleanedKeys = progress.completedKeys.filter(key => !badKeySet.has(key));

  console.log(`從進度檔移除 ${progress.completedKeys.length - cleanedKeys.length} 個 keys`);

  // 從輸出檔移除錯誤翻譯
  for (const badKey of badKeys) {
    if (badKey.startsWith("prefix:")) {
      const prefixKey = badKey.replace("prefix:", "");
      delete output.prefixes[prefixKey];
    } else if (badKey.startsWith("lexicon:")) {
      const parts = badKey.split(":");
      const lexiconId = parts[1];
      const type = parts[2];

      if (type === "main") {
        if (output.lexicons[lexiconId]) {
          delete output.lexicons[lexiconId].main;
        }
      } else if (type === "property") {
        const propKey = parts[3];
        if (output.lexicons[lexiconId]?.properties) {
          delete output.lexicons[lexiconId].properties![propKey];
        }
      } else if (type === "parameter") {
        const paramKey = parts[3];
        if (output.lexicons[lexiconId]?.parameters) {
          delete output.lexicons[lexiconId].parameters![paramKey];
        }
      }
    }
  }

  // 清理空的 lexicons
  for (const [lexiconId, lexicon] of Object.entries(output.lexicons)) {
    if (lexicon.properties && Object.keys(lexicon.properties).length === 0) {
      delete lexicon.properties;
    }
    if (lexicon.parameters && Object.keys(lexicon.parameters).length === 0) {
      delete lexicon.parameters;
    }
    if (!lexicon.main && !lexicon.properties && !lexicon.parameters) {
      delete output.lexicons[lexiconId];
    }
  }

  // 儲存清理後的檔案
  progress.completedKeys = cleanedKeys;
  progress.lastUpdated = new Date().toISOString();

  await fs.writeFile(PROGRESS_PATH, JSON.stringify(progress, null, 2));
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2));

  console.log("\n已儲存清理後的檔案");
  console.log(`剩餘已完成的 keys: ${cleanedKeys.length}`);
  console.log(`待重新翻譯: ${badKeys.length}`);
}

main().catch(console.error);
