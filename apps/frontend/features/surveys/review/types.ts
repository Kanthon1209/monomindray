export type ReviewTab = "pending" | "approved";

export type DraftState = {
  answers: Record<string, any>;
  hospitalId?: number;
};
