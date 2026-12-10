export function categoryOptions(categories) {
  return categories.filter((category) => !category.parent).flatMap((root) => [
    root,
    ...categories.filter(({ parent }) => parent === root.id)
      .map((child) => ({ id: child.id, name: `${root.name} / ${child.name}` })),
  ]);
}

export function addCategory(categories, input, id) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const parent = input?.parent ?? '';
  if (!name || name.length > 45) throw new Error('请填写 1 至 45 个字符的栏目名称。');
  if (typeof parent !== 'string' || (parent && !categories.some((category) => category.id === parent && !category.parent))) {
    throw new Error('请选择有效的一级栏目。');
  }
  const existing = categories.find((category) => category.id === id);
  if (existing?.name === name && (existing.parent ?? '') === parent) return null;
  if (existing) throw new Error('这个栏目已经提交，请刷新列表后再新增。');
  const key = (value) => value.normalize('NFKC').toLowerCase();
  if (categories.some((category) => (category.parent ?? '') === parent && key(category.name) === key(name))) {
    throw new Error('同一级下已有这个栏目。');
  }
  return [...categories, { id, name, ...(parent ? { parent } : {}) }];
}
