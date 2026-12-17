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

// prefix: a link must be a listing page on that site. The scraper skips anything else
// (ALERT_URL_PREFIXES in scraper_orchestrator.py), so keep the two lists the same.
export const PLATFORM_META = [
  { id: "gcx" as const, label: "GCX", prefix: "https://gcx.app/buy-", placeholder: "https://gcx.app/buy-example-gift-cards" },
  { id: "cardcash" as const, label: "CardCash", prefix: "https://www.cardcash.com/buy-gift-cards/", placeholder: "https://www.cardcash.com/buy-gift-cards/example" },
  { id: "carddepot" as const, label: "CardDepot", prefix: "https://carddepot.com/brands/", placeholder: "https://carddepot.com/brands/example" },
];

export const isPlatformUrl = (id: keyof FormData["urls"], url: string) =>
  url.trim().startsWith(PLATFORM_META.find((p) => p.id === id)!.prefix);