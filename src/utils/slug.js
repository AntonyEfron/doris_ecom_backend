/**
 * Convert arbitrary text into a URL-safe lowercase slug.
 */
function slugify(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .toString()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Escape special regular expression characters in user search input.
 */
function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  slugify,
  escapeRegex,
};
