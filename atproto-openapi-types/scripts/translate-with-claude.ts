/**
 * 自動化翻譯腳本
 * 使用 Claude Agent SDK 將 API 文件描述翻譯成繁體中文
 * 自動繼承 Claude Code 的認證
 */

import { query } from "@anthropic-ai/claude-agent-sdk";
import * as fs from "node:fs/promises";

const TEMPLATE_PATH = "./atproto-openapi-types/translations/zh-TW.template.json";
const OUTPUT_PATH = "./atproto-openapi-types/translations/zh-TW.json";
const PROGRESS_PATH = "./atproto-openapi-types/translations/translation-progress.json";
const DELAY_MS = 10; // 500 毫秒延遲

// 翻譯檔結構
interface TranslationFile {
  meta: {
    locale: string;
    version: string;
    lastUpdated: string;
    totalKeys?: number;
  };
  prefixes: Record<string, string>;
  lexicons: Record<string, LexiconTranslation>;
}

interface LexiconTranslation {
  main?: string;
  properties?: Record<string, string>;
  parameters?: Record<string, string>;
}

// 進度檔結構
interface ProgressFile {
  completedKeys: string[];
  lastUpdated: string;
}

/**
 * 延遲函式
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 呼叫 Claude Agent SDK 翻譯文字
 * 自動繼承 Claude Code 的認證
 */
async function translateText(text: string): Promise<string> {
  const stream = query({
    prompt: `[系統指令] 你是翻譯機器。只輸出翻譯，不要說任何其他的話。

翻譯成繁體中文：${text}`,
    options: {
      model: "haiku",
      maxTurns: 1,
    },
  });

  let resultText = "";

  // 迭代 stream 取得結果
  for await (const item of stream) {
    if (item.type === "result") {
      break;
    } else if (item.type === "assistant") {
      for (const chunk of item.message.content) {
        if (chunk.type === "text") {
          resultText += chunk.text;
        }
      }
    }
  }

  if (!resultText) {
    throw new Error("No result received from Claude");
  }

  // 後處理：清理結果
  return cleanTranslation(resultText.trim(), text);
}

/**
 * 清理翻譯結果，提取乾淨的翻譯
 */
function cleanTranslation(result: string, original: string): string {
  // 如果結果很短且沒有問題模式，直接回傳
  if (result.length < 100 && !result.includes("我") && !result.includes("您")) {
    return result;
  }

  // 嘗試提取粗體文字 **...**
  const boldMatch = result.match(/\*\*([^*]+)\*\*/);
  if (boldMatch && boldMatch[1].length > 5) {
    const extracted = boldMatch[1].trim();
    // 確保不是英文（原文）
    if (!/^[a-zA-Z\s]+$/.test(extracted)) {
      return extracted;
    }
  }

  // 嘗試提取 > 開頭的引用
  const quoteMatch = result.match(/>\s*([^\n]+)/);
  if (quoteMatch && /[\u4e00-\u9fff]/.test(quoteMatch[1])) {
    return quoteMatch[1].trim();
  }

  // 嘗試提取「翻譯：」或「翻譯結果：」後面的內容
  const transMatch = result.match(/翻譯[：:]\s*\n?\s*([^\n]+)/);
  if (transMatch && /[\u4e00-\u9fff]/.test(transMatch[1])) {
    return transMatch[1].replace(/\*\*/g, "").trim();
  }

  // 如果包含問題模式，嘗試找到第一行有中文的內容
  const lines = result.split("\n").filter(l => l.trim());
  for (const line of lines) {
    const cleaned = line.replace(/\*\*/g, "").replace(/^>\s*/, "").trim();
    // 如果這行主要是中文且不是問句
    if (/[\u4e00-\u9fff]/.test(cleaned) &&
        !cleaned.includes("我") &&
        !cleaned.includes("您") &&
        !cleaned.includes("？") &&
        !cleaned.includes("請") &&
        cleaned.length > 3 &&
        cleaned.length < 200) {
      return cleaned;
    }
  }

  // 最後手段：回傳原始結果
  return result;
}

/**
 * 載入進度檔
 */
async function loadProgress(): Promise<ProgressFile> {
  try {
    const content = await fs.readFile(PROGRESS_PATH, "utf-8");
    return JSON.parse(content);
  } catch {
    return { completedKeys: [], lastUpdated: new Date().toISOString() };
  }
}

/**
 * 儲存進度
 */
async function saveProgress(progress: ProgressFile): Promise<void> {
  progress.lastUpdated = new Date().toISOString();
  await fs.writeFile(PROGRESS_PATH, JSON.stringify(progress, null, 2));
}

/**
 * 載入現有的輸出檔（如果存在）
 */
async function loadExistingOutput(): Promise<TranslationFile | null> {
  try {
    const content = await fs.readFile(OUTPUT_PATH, "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * 儲存輸出檔
 */
async function saveOutput(data: TranslationFile): Promise<void> {
  data.meta.lastUpdated = new Date().toISOString().split("T")[0];
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(data, null, 2));
}

/**
 * 收集所有需要翻譯的項目
 */
function collectTranslationItems(
  template: TranslationFile
): Array<{ key: string; text: string; path: string[] }> {
  const items: Array<{ key: string; text: string; path: string[] }> = [];

  // 收集 prefixes
  for (const [prefixKey, text] of Object.entries(template.prefixes)) {
    if (text && text.trim()) {
      items.push({
        key: `prefix:${prefixKey}`,
        text,
        path: ["prefixes", prefixKey],
      });
    }
  }

  // 收集 lexicons
  for (const [lexiconId, lexicon] of Object.entries(template.lexicons)) {
    // main 描述
    if (lexicon.main) {
      items.push({
        key: `lexicon:${lexiconId}:main`,
        text: lexicon.main,
        path: ["lexicons", lexiconId, "main"],
      });
    }

    // properties
    if (lexicon.properties) {
      for (const [propKey, text] of Object.entries(lexicon.properties)) {
        items.push({
          key: `lexicon:${lexiconId}:property:${propKey}`,
          text,
          path: ["lexicons", lexiconId, "properties", propKey],
        });
      }
    }

    // parameters
    if (lexicon.parameters) {
      for (const [paramKey, text] of Object.entries(lexicon.parameters)) {
        items.push({
          key: `lexicon:${lexiconId}:parameter:${paramKey}`,
          text,
          path: ["lexicons", lexiconId, "parameters", paramKey],
        });
      }
    }
  }

  return items;
}

/**
 * 設定翻譯結果到輸出物件
 */
function setTranslation(
  output: TranslationFile,
  path: string[],
  value: string
): void {
  if (path[0] === "prefixes") {
    output.prefixes[path[1]] = value;
  } else if (path[0] === "lexicons") {
    const lexiconId = path[1];
    if (!output.lexicons[lexiconId]) {
      output.lexicons[lexiconId] = {};
    }

    if (path[2] === "main") {
      output.lexicons[lexiconId].main = value;
    } else if (path[2] === "properties") {
      if (!output.lexicons[lexiconId].properties) {
        output.lexicons[lexiconId].properties = {};
      }
      output.lexicons[lexiconId].properties![path[3]] = value;
    } else if (path[2] === "parameters") {
      if (!output.lexicons[lexiconId].parameters) {
        output.lexicons[lexiconId].parameters = {};
      }
      output.lexicons[lexiconId].parameters![path[3]] = value;
    }
  }
}

/**
 * 主程式
 */
async function main() {
  console.log("載入翻譯模板...");
  const templateContent = await fs.readFile(TEMPLATE_PATH, "utf-8");
  const template: TranslationFile = JSON.parse(templateContent);

  console.log("載入進度...");
  const progress = await loadProgress();
  const completedSet = new Set(progress.completedKeys);

  console.log("載入現有輸出...");
  let output = await loadExistingOutput();
  if (!output) {
    output = {
      meta: {
        locale: "zh-TW",
        version: "1.0.0",
        lastUpdated: new Date().toISOString().split("T")[0],
      },
      prefixes: {},
      lexicons: {},
    };
  }

  console.log("收集翻譯項目...");
  const items = collectTranslationItems(template);
  const pendingItems = items.filter((item) => !completedSet.has(item.key));

  console.log(`總共 ${items.length} 項，已完成 ${completedSet.size} 項，待翻譯 ${pendingItems.length} 項`);

  if (pendingItems.length === 0) {
    console.log("所有項目已翻譯完成！");
    return;
  }

  const estimatedTime = Math.ceil((pendingItems.length * DELAY_MS) / 1000 / 60);
  console.log(`預估剩餘時間：約 ${estimatedTime} 分鐘`);
  console.log("開始翻譯...\n");

  for (let i = 0; i < pendingItems.length; i++) {
    const item = pendingItems[i];
    const progressPercent = (((completedSet.size + i + 1) / items.length) * 100).toFixed(1);

    console.log(`[${progressPercent}%] 翻譯: ${item.key}`);

    try {
      const translated = await translateText(item.text);
      setTranslation(output, item.path, translated);

      // 更新進度
      progress.completedKeys.push(item.key);
      await saveProgress(progress);
      await saveOutput(output);

      console.log(`  ✓ 完成`);
    } catch (error) {
      console.error(`  ✗ 錯誤: ${error}`);
      console.log("儲存進度後停止...");
      await saveProgress(progress);
      await saveOutput(output);
      throw error;
    }

    // 延遲（最後一個不用等）
    if (i < pendingItems.length - 1) {
      console.log(`  等待 ${DELAY_MS / 1000} 秒...`);
      await delay(DELAY_MS);
    }
  }

  console.log("\n翻譯完成！");
  console.log(`輸出檔案: ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error("執行失敗:", error);
  process.exit(1);
});
