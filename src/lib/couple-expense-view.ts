export const expenseSorts = { date: "วันที่", description: "ชื่อรายการ", owner: "ผู้จ่าย", category: "ประเภท", amount: "ยอดเงิน", split: "การแบ่งค่าใช้จ่าย" } as const;
export const expenseSplitFilters = { all: "ทั้งหมด", shared: "รายการแบ่งจ่าย", personal: "รายการที่ยังไม่แบ่ง" } as const;
export type CoupleExpenseView = { sort: keyof typeof expenseSorts; direction: "asc" | "desc"; split: keyof typeof expenseSplitFilters };
export function coupleExpenseView(params: { sort?: string | null; direction?: string | null; split?: string | null }): CoupleExpenseView {
  return {
    sort: params.sort && Object.hasOwn(expenseSorts,params.sort) ? params.sort as CoupleExpenseView["sort"] : "date",
    direction: params.direction === "asc" ? "asc" : "desc",
    split: params.split && Object.hasOwn(expenseSplitFilters,params.split) ? params.split as CoupleExpenseView["split"] : "all",
  };
}
export function coupleExpenseHref(view: CoupleExpenseView, page: number, entryPage: number, anchor = "couple-expenses") {
  return `/couple?${new URLSearchParams({ ...view, page: String(page), entryPage: String(entryPage) })}#${anchor}`;
}
