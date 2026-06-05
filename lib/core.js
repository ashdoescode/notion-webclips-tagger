import { Client } from "@notionhq/client";
import Anthropic from "@anthropic-ai/sdk";
import { config } from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

config({ path: join(dirname(fileURLToPath(import.meta.url)), "../.env") });

const notion = new Client({ auth: process.env.NOTION_TOKEN });
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export const DATABASE_ID = "184ba7de6b324b25b2e13373d90fe6fc";

export const CATEGORIES = ["Tools", "Resources", "Inspiration"];

export const TAGS = [
  "AI", "Guide", "3D", "Feature", "Audio", "Pricing", "Design", "Plugin",
  "Free", "Code", "Webflow", "Marketing", "SEO", "Integration", "Template",
  "Productivity", "Article", "Shareable", "AR", "Figma", "Animation",
  "Music Video", "IxD",
];

const CATEGORY_GUIDE = `
- Tools: Software, apps, services, libraries, frameworks, plugins — things you USE
- Resources: Articles, guides, tutorials, references, newsletters, courses — things you READ or LEARN FROM
- Inspiration: Portfolios, showcases, award sites, creative work, design galleries — things that INSPIRE
`.trim();

const untaggedFilter = {
  or: [
    { property: "Category", select: { is_empty: true } },
    { property: "Tags", multi_select: { is_empty: true } },
  ],
};

const unrenamedFilter = {
  property: "Renamed",
  checkbox: { equals: false },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function extractCleanText(raw, wordLimit = 400) {
  if (!raw) return "";
  let text = raw
    .replace(/!\[.*?\]\(.*?\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, "$1")
    .replace(/^[-*_]{3,}\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.split(/\s+/).filter(Boolean).slice(0, wordLimit).join(" ");
}

export function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "";
  }
}

export function parsePage(page) {
  const props = page.properties;
  const title = props.Name?.title?.map((t) => t.plain_text).join("") || "(untitled)";
  const url = props["URL"]?.url || "";
  const existingCategory = props.Category?.select?.name || null;
  const existingTags = props.Tags?.multi_select?.map((t) => t.name) || [];
  return { id: page.id, title, url, existingCategory, existingTags };
}

export function blocksToText(blocks) {
  return blocks
    .map((block) => {
      const type = block.type;
      const content = block[type];
      if (!content) return "";
      if (Array.isArray(content.rich_text)) {
        return content.rich_text.map((rt) => rt.plain_text).join("");
      }
      return "";
    })
    .join("\n");
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function stripCodeFence(raw) {
  return raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

// ---------------------------------------------------------------------------
// Notion fetchers
// ---------------------------------------------------------------------------

async function paginateAll(queryParams) {
  const pages = [];
  let cursor;
  do {
    const response = await notion.databases.query({
      ...queryParams,
      start_cursor: cursor,
    });
    pages.push(...response.results);
    cursor = response.has_more ? response.next_cursor : undefined;
  } while (cursor);
  return pages;
}

export async function fetchUntaggedPages() {
  return paginateAll({ database_id: DATABASE_ID, filter: untaggedFilter });
}

export async function fetchUnrenamedPages() {
  return paginateAll({ database_id: DATABASE_ID, filter: unrenamedFilter });
}

export async function fetchStats() {
  const [total, untagged, unrenamed] = await Promise.all([
    paginateAll({ database_id: DATABASE_ID }),
    paginateAll({ database_id: DATABASE_ID, filter: untaggedFilter }),
    paginateAll({ database_id: DATABASE_ID, filter: unrenamedFilter }),
  ]);
  return { total: total.length, untagged: untagged.length, unrenamed: unrenamed.length };
}

export async function fetchPageContent(pageId) {
  const blocks = [];
  let cursor;
  do {
    const response = await notion.blocks.children.list({ block_id: pageId, start_cursor: cursor });
    blocks.push(...response.results);
    cursor = response.has_more ? response.next_cursor : undefined;
    if (blocksToText(blocks).split(/\s+/).length > 600) break;
  } while (cursor);
  return blocksToText(blocks);
}

// ---------------------------------------------------------------------------
// Notion writers
// ---------------------------------------------------------------------------

export async function updatePage(pageId, { category, tags }, existingCategory, existingTags) {
  const properties = {};
  if (category && !existingCategory) {
    properties.Category = { select: { name: category } };
  }
  if (tags.length > 0 && existingTags.length === 0) {
    properties.Tags = { multi_select: tags.map((name) => ({ name })) };
  }
  if (Object.keys(properties).length === 0) return false;
  await notion.pages.update({ page_id: pageId, properties });
  return true;
}

export async function updatePageRename(pageId, newTitle) {
  await notion.pages.update({
    page_id: pageId,
    properties: {
      Name: { title: [{ text: { content: newTitle } }] },
      Renamed: { checkbox: true },
    },
  });
}

// ---------------------------------------------------------------------------
// AI classification
// ---------------------------------------------------------------------------

export async function classify(item, bodyText) {
  const snippet = extractCleanText(bodyText);
  const domain = extractDomain(item.url);

  const prompt = `You are classifying a saved web clip for a designer/developer's Notion library.

Title: ${item.title}
Domain: ${domain}
Content snippet:
"""
${snippet || "(no content available)"}
"""

CATEGORIES (choose exactly one):
${CATEGORY_GUIDE}

TAGS (choose all that apply — only from this exact list, no others):
${TAGS.join(", ")}

Respond with JSON only, no explanation:
{
  "category": "<one of: Tools | Resources | Inspiration>",
  "tags": ["<tag1>", "<tag2>"]
}`;

  const response = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 200,
    messages: [{ role: "user", content: prompt }],
  });

  const raw = stripCodeFence(response.content[0].text);
  try {
    const result = JSON.parse(raw);
    const category = CATEGORIES.includes(result.category) ? result.category : null;
    const tags = (result.tags || []).filter((t) => TAGS.includes(t));
    return { category, tags };
  } catch {
    return { category: null, tags: [] };
  }
}

export async function rename(item, bodyText) {
  const snippet = extractCleanText(bodyText);
  const domain = extractDomain(item.url);

  const prompt = `You are generating improved titles for saved web clips in a designer/developer's Notion library.

Title: ${item.title}
Domain: ${domain}
Content snippet:
"""
${snippet || "(no content available)"}
"""

Generate a concise 5–10 word title that:
- Captures the specific topic (not just the site name)
- Uses plain language a person would scan for later
- Avoids click-bait phrasing and filler words
- Does not start with "How to" unless it truly is a tutorial

Respond with JSON only: {"title": "<improved title>"}`;

  const response = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 100,
    messages: [{ role: "user", content: prompt }],
  });

  const raw = stripCodeFence(response.content[0].text);
  try {
    const result = JSON.parse(raw);
    return { title: result.title || item.title };
  } catch {
    return { title: item.title };
  }
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export async function runClassify(emit) {
  emit({ type: "log", msg: "🔍 Fetching untagged clips..." });
  const pages = await fetchUntaggedPages();

  if (pages.length === 0) {
    emit({ type: "done", msg: "✅ All clips already tagged. Nothing to do." });
    return;
  }

  emit({ type: "log", msg: `Found ${pages.length} clip(s) to classify.\n` });
  let updated = 0, skipped = 0;

  for (const page of pages) {
    const item = parsePage(page);
    emit({ type: "log", msg: `→ "${item.title}"` });

    let bodyText = "";
    try {
      bodyText = await fetchPageContent(item.id);
    } catch {
      emit({ type: "warn", msg: `  ⚠ Could not fetch content for "${item.title}"` });
    }

    const result = await classify(item, bodyText);

    if (!result.category && result.tags.length === 0) {
      emit({ type: "warn", msg: `  — skipped (classification failed)` });
      skipped++;
    } else {
      try {
        await updatePage(item.id, result, item.existingCategory, item.existingTags);
        emit({ type: "log", msg: `  Category: ${result.category || "(kept)"} | Tags: ${result.tags.join(", ") || "(kept)"}` });
        updated++;
      } catch (err) {
        emit({ type: "warn", msg: `  — error writing to Notion: ${err.message}` });
        skipped++;
      }
    }

    await delay(300);
  }

  emit({ type: "done", msg: `\n✅ Done. ${updated} updated, ${skipped} skipped.` });
}

export async function runRename(emit) {
  emit({ type: "log", msg: "🔍 Fetching unrenamed clips..." });
  const pages = await fetchUnrenamedPages();

  if (pages.length === 0) {
    emit({ type: "done", msg: "✅ All clips already renamed. Nothing to do." });
    return;
  }

  emit({ type: "log", msg: `Found ${pages.length} clip(s) to rename.\n` });
  let updated = 0, skipped = 0;

  for (const page of pages) {
    const item = parsePage(page);
    emit({ type: "log", msg: `→ "${item.title}"` });

    let bodyText = "";
    try {
      bodyText = await fetchPageContent(item.id);
    } catch {
      emit({ type: "warn", msg: `  ⚠ Could not fetch content` });
    }

    const result = await rename(item, bodyText);

    try {
      await updatePageRename(item.id, result.title);
      emit({ type: "log", msg: `  → "${result.title}"` });
      updated++;
    } catch (err) {
      emit({ type: "warn", msg: `  — error writing to Notion: ${err.message}` });
      skipped++;
    }

    await delay(300);
  }

  emit({ type: "done", msg: `\n✅ Done. ${updated} renamed, ${skipped} skipped.` });
}

export async function runClassifyAndRename(emit) {
  emit({ type: "log", msg: "🔍 Fetching untagged clips..." });
  const pages = await fetchUntaggedPages();

  if (pages.length === 0) {
    emit({ type: "done", msg: "✅ All clips already tagged. Nothing to do." });
    return;
  }

  emit({ type: "log", msg: `Found ${pages.length} clip(s) to classify and rename.\n` });
  let updated = 0, skipped = 0;

  for (const page of pages) {
    const item = parsePage(page);
    emit({ type: "log", msg: `→ "${item.title}"` });

    let bodyText = "";
    try {
      bodyText = await fetchPageContent(item.id);
    } catch {
      emit({ type: "warn", msg: `  ⚠ Could not fetch content` });
    }

    const [classifyResult, renameResult] = await Promise.all([
      classify(item, bodyText),
      rename(item, bodyText),
    ]);

    let ok = true;
    try {
      await updatePage(item.id, classifyResult, item.existingCategory, item.existingTags);
      emit({ type: "log", msg: `  Category: ${classifyResult.category || "(kept)"} | Tags: ${classifyResult.tags.join(", ") || "(kept)"}` });
    } catch (err) {
      emit({ type: "warn", msg: `  — error writing category/tags: ${err.message}` });
      ok = false;
    }

    try {
      await updatePageRename(item.id, renameResult.title);
      emit({ type: "log", msg: `  → "${renameResult.title}"` });
    } catch (err) {
      emit({ type: "warn", msg: `  — error writing title: ${err.message}` });
      ok = false;
    }

    ok ? updated++ : skipped++;
    await delay(300);
  }

  emit({ type: "done", msg: `\n✅ Done. ${updated} updated, ${skipped} skipped.` });
}
