const { escapeRegex } = require('./slug');

const DEFAULT_RESERVED_FIELDS = ['page', 'sort', 'limit', 'fields', 'q'];
const ALLOWED_OPERATORS = new Set(['gt', 'gte', 'lt', 'lte', 'in', 'nin', 'ne']);
const BLOCKED_SELECT_FIELDS = new Set(['password', 'passwordResetToken', 'passwordResetExpires', '__v']);

function castScalar(val) {
  if (val === 'true') return true;
  if (val === 'false') return false;
  if (val !== '' && !Number.isNaN(Number(val)) && /^-?\d+(\.\d+)?$/.test(String(val).trim())) {
    return Number(val);
  }
  return val;
}

function buildFilterObject(queryObj, extraReserved = []) {
  const reserved = new Set([...DEFAULT_RESERVED_FIELDS, ...extraReserved]);
  const filter = {};

  for (const [key, rawVal] of Object.entries(queryObj || {})) {
    if (reserved.has(key) || rawVal === undefined || rawVal === '') continue;
    if (key.startsWith('$')) continue;

    if (rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
      const opObj = {};
      for (const [opKey, opVal] of Object.entries(rawVal)) {
        if (!ALLOWED_OPERATORS.has(opKey)) continue;
        if (opKey === 'in' || opKey === 'nin') {
          const arr = Array.isArray(opVal)
            ? opVal
            : String(opVal)
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
          opObj[`$${opKey}`] = arr.map(castScalar);
        } else {
          opObj[`$${opKey}`] = castScalar(opVal);
        }
      }
      if (Object.keys(opObj).length > 0) {
        filter[key] = opObj;
      }
    } else {
      filter[key] = castScalar(rawVal);
    }
  }

  return filter;
}

class ApiFeatures {
  /**
   * @param {import('mongoose').Model} model
   * @param {Object} queryString - Express req.query
   * @param {Object} options
   */
  constructor(model, queryString = {}, options = {}) {
    this.model = model;
    this.queryString = queryString;
    this.baseFilter = options.baseFilter ? { ...options.baseFilter } : {};
    this.extraReserved = options.reservedFields || [];
    this.searchFields = options.searchFields || [];
    this.defaultSort = options.defaultSort || '-createdAt';
    this.populateOptions = options.populate || null;
    this.defaultLimit = options.defaultLimit || 20;
    this.maxLimit = options.maxLimit || 100;

    this.filterConditions = [];
    this.sortBy = this.defaultSort;
    this.selectFields = '-__v';
    this.page = 1;
    this.limit = this.defaultLimit;
  }

  filter(additionalFilter = {}) {
    const queryFilter = buildFilterObject(this.queryString, this.extraReserved);
    if (Object.keys(this.baseFilter).length > 0) {
      this.filterConditions.push(this.baseFilter);
    }
    if (Object.keys(queryFilter).length > 0) {
      this.filterConditions.push(queryFilter);
    }
    if (additionalFilter && Object.keys(additionalFilter).length > 0) {
      this.filterConditions.push(additionalFilter);
    }
    return this;
  }

  search(fields = this.searchFields) {
    const q = typeof this.queryString.q === 'string' ? this.queryString.q.trim() : '';
    if (q && fields.length > 0) {
      const regex = new RegExp(escapeRegex(q), 'i');
      this.filterConditions.push({
        $or: fields.map((field) => ({ [field]: regex })),
      });
    }
    return this;
  }

  sort(defaultSort = this.defaultSort) {
    if (typeof this.queryString.sort === 'string' && this.queryString.sort.trim()) {
      this.sortBy = this.queryString.sort
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' ');
    } else {
      this.sortBy = defaultSort;
    }
    return this;
  }

  limitFields() {
    if (typeof this.queryString.fields === 'string' && this.queryString.fields.trim()) {
      const requested = this.queryString.fields
        .split(',')
        .map((f) => f.trim())
        .filter((f) => {
          if (!f) return false;
          const clean = f.replace(/^[+-]/, '');
          return !BLOCKED_SELECT_FIELDS.has(clean);
        });
      if (requested.length > 0) {
        this.selectFields = requested.join(' ');
      }
    }
    return this;
  }

  paginate() {
    const parsedPage = parseInt(this.queryString.page, 10);
    const parsedLimit = parseInt(this.queryString.limit, 10);
    this.page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const rawLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : this.defaultLimit;
    this.limit = Math.min(rawLimit, this.maxLimit);
    this.skip = (this.page - 1) * this.limit;
    return this;
  }

  buildMongoFilter() {
    if (this.filterConditions.length === 0) return {};
    if (this.filterConditions.length === 1) return this.filterConditions[0];
    return { $and: this.filterConditions };
  }

  async execute() {
    const mongoFilter = this.buildMongoFilter();

    let query = this.model
      .find(mongoFilter)
      .sort(this.sortBy)
      .select(this.selectFields)
      .skip(this.skip || 0)
      .limit(this.limit);

    if (this.populateOptions) {
      if (Array.isArray(this.populateOptions)) {
        for (const pop of this.populateOptions) {
          query = query.populate(pop);
        }
      } else {
        query = query.populate(this.populateOptions);
      }
    }

    const [total, data] = await Promise.all([
      this.model.countDocuments(mongoFilter),
      query,
    ]);

    const pages = total === 0 ? 0 : Math.ceil(total / this.limit);

    return {
      results: data.length,
      total,
      page: this.page,
      pages,
      data,
    };
  }
}

function sendPaginated(res, result, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    results: result.results,
    total: result.total,
    page: result.page,
    pages: result.pages,
    data: result.data,
  });
}

module.exports = {
  ApiFeatures,
  sendPaginated,
  buildFilterObject,
};
