// Çekirdek yanıtlarını src/core/ops.js'in döndürdüğü biçime getirir; arayüz iki kaynağı da aynı görür.
export const SHAPE = {
  strong: (r) => Object.assign(r.list, { total: r.total, largest: r.largest }),
  weak: (r) => Object.assign(r.list, { total: r.total }),
  cores: (r) => Object.assign(r.list, { total: r.total, shells: r.shells, max: r.max }),
};
export const shape = (op, r) => (SHAPE[op] ? SHAPE[op](r) : r);
