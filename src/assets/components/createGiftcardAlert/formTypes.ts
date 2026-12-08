// Shared by the modal and its step components

export interface FormData {
  brand: string;
  minCardValue: number;
  maxCardValue: number;
  minDiscountPercent: number;
  platforms: { gcx: boolean; cardcash: boolean; carddepot: boolean };
  urls: { gcx: string; cardcash: string; carddepot: string };
}

export const DEFAULT_FORM: FormData = {
  brand: "",
  minCardValue: 20,
  maxCardValue: 100,
  minDiscountPercent: 8.5,
  platforms: { gcx: true, cardcash: true, carddepot: true },
  urls: { gcx: "", cardcash: "", carddepot: "" },
};

export const PLATFORM_META = [
  { id: "gcx" as const, label: "GCX", placeholder: "https://gcx.app/example" },
  { id: "cardcash" as const, label: "CardCash", placeholder: "https://www.cardcash.com/buy-gift-cards/example" },
  { id: "carddepot" as const, label: "CardDepot", placeholder: "https://carddepot.com/brands/example" },
];