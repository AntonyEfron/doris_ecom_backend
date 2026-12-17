const Category = require('../models/Category');
const AppError = require('../utils/AppError');

let cachedCategoryOptions = null;
let categoryCacheTimestamp = 0;
const CATEGORY_CACHE_TTL_MS = 5 * 60 * 1000;

async function getCategoryOptions() {
  const now = Date.now();
  if (cachedCategoryOptions && now - categoryCacheTimestamp < CATEGORY_CACHE_TTL_MS) {
    return cachedCategoryOptions;
  }

  const categories = await Category.find({ isActive: true })
    .select('_id name parent audience ancestors')
    .lean();

  const categoryMap = new Map(categories.map((c) => [String(c._id), c]));

  const formatted = categories.map((c) => ({
    id: String(c._id),
    name: c.name,
    parentId: c.parent ? String(c.parent) : null,
    parentName: c.parent ? categoryMap.get(String(c.parent))?.name || null : null,
    audience: c.audience || 'unisex',
  }));

  cachedCategoryOptions = formatted;
  categoryCacheTimestamp = now;
  return formatted;
}

function normalizeString(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function matchName(name1, name2) {
  const n1 = normalizeString(name1);
  const n2 = normalizeString(name2);
  if (!n1 || !n2) return false;
  if (n1 === n2) return true;
  if (n1 === `${n2}s` || n2 === `${n1}s`) return true;
  if (n1 === `${n2}es` || n2 === `${n1}es`) return true;
  return false;
}

function normalizeGender(rawGender, fallbackAudience = 'unisex') {
  const val = String(rawGender || '').trim().toLowerCase();
  if (val === 'women' || val === 'woman' || val === 'female' || val === 'ladies') return 'women';
  if (val === 'men' || val === 'man' || val === 'male') return 'men';
  if (val === 'unisex' || val === 'both') return 'unisex';
  if (fallbackAudience === 'men' || fallbackAudience === 'women') return fallbackAudience;
  return 'unisex';
}

function normalizeHex(hex) {
  if (!hex || typeof hex !== 'string') return '#161412';
  let h = hex.trim();
  if (!h.startsWith('#')) h = `#${h}`;
  if (/^#[0-9A-Fa-f]{3}$/.test(h)) {
    return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`.toUpperCase();
  }
  if (/^#[0-9A-Fa-f]{6}$/.test(h)) {
    return h.toUpperCase();
  }
  return '#161412';
}

function normalizeSingleImage(img, fallbackMime = 'image/jpeg') {
  if (!img) return null;
  let base64 = '';
  let mimeType = fallbackMime;

  if (Buffer.isBuffer(img)) {
    base64 = img.toString('base64');
  } else if (typeof img === 'object' && img !== null) {
    if (img.buffer && Buffer.isBuffer(img.buffer)) {
      base64 = img.buffer.toString('base64');
      mimeType = img.mimetype || img.mimeType || fallbackMime;
    } else if (img.data) {
      base64 = String(img.data);
      mimeType = img.mimeType || img.mimetype || fallbackMime;
    }
  } else if (typeof img === 'string') {
    const dataUriMatch = img.match(/^data:([^;]+);base64,(.+)$/);
    if (dataUriMatch) {
      mimeType = dataUriMatch[1];
      base64 = dataUriMatch[2];
    } else {
      base64 = img;
    }
  }

  if (!base64) return null;

  if (!mimeType || mimeType === 'application/octet-stream' || !mimeType.startsWith('image/')) {
    try {
      const header = Buffer.from(base64.slice(0, 32), 'base64');
      if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
        mimeType = 'image/jpeg';
      } else if (
        header.length >= 4 &&
        header[0] === 0x89 &&
        header[1] === 0x50 &&
        header[2] === 0x4e &&
        header[3] === 0x47
      ) {
        mimeType = 'image/png';
      } else if (
        header.length >= 12 &&
        header.toString('ascii', 0, 4) === 'RIFF' &&
        header.toString('ascii', 8, 12) === 'WEBP'
      ) {
        mimeType = 'image/webp';
      } else if (header.length >= 12 && header.toString('ascii', 4, 8) === 'ftyp') {
        mimeType = 'image/heic';
      } else {
        mimeType = 'image/jpeg';
      }
    } catch {
      mimeType = 'image/jpeg';
    }
  }

  return { base64, mimeType };
}

function resolveAndValidateProduct(parsed, categoryOptions) {
  const topCategories = categoryOptions.filter((c) => !c.parentId);
  const childCategories = categoryOptions.filter((c) => Boolean(c.parentId));

  // 1. Match primary category (prefer top-level, fall back to any)
  let category = topCategories.find((c) => matchName(c.name, parsed.category));
  if (!category && parsed.category) {
    const normP = normalizeString(parsed.category);
    category = topCategories.find((c) => {
      const normC = normalizeString(c.name);
      return normC && normP && (normC.includes(normP) || normP.includes(normC));
    });
  }

  // 2. Match subcategory under matched category
  let subCategory = null;
  if (category && parsed.subCategory) {
    subCategory = childCategories.find(
      (c) => String(c.parentId) === String(category.id) && matchName(c.name, parsed.subCategory)
    );
  }

  // 3. Global subcategory match -> recover parent
  if (!subCategory && parsed.subCategory) {
    subCategory = childCategories.find((c) => matchName(c.name, parsed.subCategory));
    if (!subCategory) {
      const normSub = normalizeString(parsed.subCategory);
      subCategory = childCategories.find((c) => {
        const normC = normalizeString(c.name);
        return normC && normSub && (normC.includes(normSub) || normSub.includes(normC));
      });
    }
    if (subCategory && subCategory.parentId) {
      const parent = categoryOptions.find((c) => String(c.id) === String(subCategory.parentId));
      if (parent) category = parent;
    }
  }

  // 4. Fallback if AI returned a child category name in `category`
  if (!category && parsed.category) {
    const matchedAny = categoryOptions.find((c) => matchName(c.name, parsed.category));
    if (matchedAny) {
      if (matchedAny.parentId) {
        subCategory = matchedAny;
        category = categoryOptions.find((c) => String(c.id) === String(matchedAny.parentId)) || matchedAny;
      } else {
        category = matchedAny;
      }
    }
  }

  if (!category && topCategories.length > 0) {
    category = topCategories[0];
  } else if (!category && categoryOptions.length > 0) {
    category = categoryOptions[0];
  }

  if (!subCategory && category) {
    const firstChild = childCategories.find((c) => String(c.parentId) === String(category.id));
    if (firstChild) subCategory = firstChild;
  }

  const tags = Array.isArray(parsed.tags)
    ? [
        ...new Set(
          parsed.tags
            .map((t) => String(t).trim().toLowerCase())
            .filter((t) => t.length > 0 && t.length <= 32)
        ),
      ].slice(0, 6)
    : [];

  return {
    name: String(parsed.name || '').trim().slice(0, 180) || 'New Piece',
    shortDescription: String(parsed.shortDescription || '').trim().slice(0, 500),
    description: String(parsed.description || '').trim().slice(0, 10000),
    gender: normalizeGender(parsed.gender, subCategory?.audience || category?.audience),
    categoryId: category?.id || '',
    categoryName: category?.name || '',
    subCategoryId: subCategory && subCategory.id !== category?.id ? subCategory.id : '',
    subCategoryName: subCategory && subCategory.id !== category?.id ? subCategory.name : '',
    tags,
    color: {
      name: String(parsed.color?.name || '').trim(),
      hex: normalizeHex(parsed.color?.hex),
    },
  };
}

async function callGeminiModel({ apiKey, model, imageParts, prompt }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [...imageParts, { text: prompt }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = json?.error?.message || `HTTP ${res.status}`;
      const err = new Error(`${model}: ${msg}`);
      err.statusCode = res.status;
      throw err;
    }

    const text = json?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      throw new Error(`${model}: Empty response from Gemini`);
    }
    return text;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Timeout: ${model} took longer than 10000ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function analyzeProductImage(imageInput, defaultMimeType = 'image/jpeg') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes('your_gemini_api_key')) {
    throw new AppError(
      'Gemini AI is not configured. Set GEMINI_API_KEY in doris_ecom_backend/.env.',
      503
    );
  }

  const rawImages = Array.isArray(imageInput) ? imageInput : [imageInput];
  const imageList = rawImages
    .map((img) => normalizeSingleImage(img, defaultMimeType))
    .filter(Boolean);

  if (imageList.length === 0) {
    throw new AppError('No valid image data could be extracted for analysis.', 400);
  }

  const categoryOptions = await getCategoryOptions();
  const topCategories = categoryOptions.filter((c) => !c.parentId);
  const childCategories = categoryOptions.filter((c) => Boolean(c.parentId));

  const categoryLines = (topCategories.length ? topCategories : categoryOptions).map((cat) => {
    const children = childCategories
      .filter((ch) => String(ch.parentId) === String(cat.id))
      .map((ch) => ch.name);
    return children.length > 0 ? `- ${cat.name}: ${children.join(', ')}` : `- ${cat.name}`;
  });

  const categoryPromptText =
    categoryLines.length > 0 ? categoryLines.join('\n') : '- Apparel';

  const prompt = `
You are a luxury fashion catalog AI for Doris.
Analyze the supplied product photo(s) and return ONLY valid JSON.

Identify:
- name: concise, editorial e-commerce product title (2-8 words, e.g. "Classic Ivory Tailored Suit")
- shortDescription: crisp 1-line highlight under 120 characters (fabric/finish/fit)
- description: clear 2-3 sentence product description covering silhouette, fabric look, neckline/sleeve/cut, and styling/occasion
- gender: one of "women", "men", or "unisex"
- category: MUST match one of the top-level categories below (if categories exist)
- subCategory: matching subcategory under that category if available, otherwise ""
- tags: 3-6 concise lowercase search tags (e.g. ["tailored", "linen", "ivory", "evening"])
- color: { "name": "Color Name", "hex": "#RRGGBB" }

ALLOWED CATEGORIES:
${categoryPromptText}

OUTPUT FORMAT (JSON ONLY, NO MARKDOWN):
{
  "name": "Classic Ivory Tailored Suit",
  "shortDescription": "Structured double-breasted wool-blend blazer set",
  "description": "Tailored in a crisp ivory drape with sharp notch lapels and clean welt pockets. Designed for effortless day-to-evening elegance.",
  "gender": "women",
  "category": "Suits",
  "subCategory": "",
  "tags": ["tailored", "ivory", "formal"],
  "color": {
    "name": "Ivory",
    "hex": "#F6F2EA"
  }
}
`;

  const imageParts = imageList.map((img) => ({
    inline_data: {
      mime_type: img.mimeType,
      data: img.base64,
    },
  }));

  const candidateModels = [
    process.env.GEMINI_MODEL,
    'gemini-flash-lite-latest',
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-2.5-flash',
    'gemini-3.5-flash',
    'gemini-3.8-flash',
  ].filter(Boolean);

  const modelPool = [...new Set(candidateModels)];

  let rawResponseText = '';
  let lastError = null;

  for (let i = 0; i < modelPool.length; i += 1) {
    const model = modelPool[i];
    try {
      rawResponseText = await callGeminiModel({ apiKey, model, imageParts, prompt });
      if (rawResponseText) break;
    } catch (err) {
      lastError = err;
      const isTransient =
        err.message?.includes('503') ||
        err.message?.includes('UNAVAILABLE') ||
        err.message?.includes('429') ||
        err.message?.includes('RESOURCE_EXHAUSTED') ||
        err.message?.includes('high demand') ||
        err.message?.includes('Timeout');

      console.warn(
        `[Gemini AI] Model ${model} failed (${err.message}). ${
          i < modelPool.length - 1 ? `Retrying with ${modelPool[i + 1]}...` : 'No more fallback models.'
        }`
      );

      if (isTransient && i < modelPool.length - 1) {
        const delay = 250 + Math.floor(Math.random() * 200);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  if (!rawResponseText) {
    throw new AppError(
      `AI product analysis failed (${lastError?.message || 'Gemini unavailable'}).`,
      503
    );
  }

  const cleaned = rawResponseText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new AppError('Gemini returned invalid JSON for product analysis.', 502);
  }

  return resolveAndValidateProduct(parsed, categoryOptions);
}

module.exports = {
  analyzeProductImage,
};
