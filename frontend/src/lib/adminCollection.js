import { adminRecords } from "./apiClient";

export function adminCollection(name) {
  const getList = (page, perPage, options = {}) => adminRecords(name, { params: { ...options, page, perPage } });
  return {
    getList,
    async getFullList(options) {
      const first = await getList(1, 200, options);
      const rows = [...first.items];
      for (let page = 2; page <= first.totalPages; page++) rows.push(...(await getList(page, 200, options)).items);
      return rows;
    },
    create: (body) => adminRecords(name, { method: "POST", body }),
    update: (id, body) => adminRecords(name + "/" + encodeURIComponent(id), { method: "PATCH", body }),
    delete: (id) => adminRecords(name + "/" + encodeURIComponent(id), { method: "DELETE" }),
  };
}
