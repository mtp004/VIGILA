import { useState, useEffect} from "react";
import { fetchBrandMaps } from "../assets/APIs/GiftcardFirestore";
import { type BrandMap } from "../assets/APIs/GiftcardFirestore";

export const useBrandSearch = () => {
  const [brandMap, setBrandMap] = useState<BrandMap[] | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFocused, setIsFocused] = useState(false);

  const suggestions = (query.trim().length > 0 ? brandMap?.filter((brand) => brand.displayName
                                                .toLowerCase()
                                                .includes(query.trim().toLowerCase())) : []
                      ) ?? [];

  useEffect(() => {
    fetchBrandMaps()
        .then((data) => {setBrandMap(data)})
        .catch((err) => setError(err.message || "Couldn't load brands"))
        .finally(() => {setLoading(false)});
  }, []);

  const clearSearch = () => {
    setQuery("");
  };

  return {
    query,
    setQuery,
    suggestions,
    loading,
    error,
    setError,
    isFocused,
    setIsFocused,
    clearSearch,
  };
};