"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Upload,
  Check,
  X,
  RefreshCw,
  Boxes,
  Save,
  Leaf,
  Flame,
  Clock,
  Scissors,
  Scale,
} from "lucide-react";

type PackKey = "100g" | "250g" | "500g" | "1kg";

type Product = {
  id: string;
  name: string;
  tamilName?: string;
  slug: string;
  emoji: string;
  shortDescription?: string;
  status: string;
  isOrganic: boolean;
  isBestSeller: boolean;
  isFeatured: boolean;
  isFreshToday: boolean;
  isCutVegetable: boolean;
  categoryId?: string;
  categoryName: string;
  variantId?: string;
  variantName: string;
  unit: string;
  mrp: number;
  price: number;
  sku: string;
  availableStock: number;
  imageUrl?: string | null;
  customIngredients?: string[];
  price100?: number;
  mrp100?: number;
  price250?: number;
  mrp250?: number;
  price500?: number;
  mrp500?: number;
  price1kg?: number;
  mrp1kg?: number;
  price2kg?: number;
  mrp2kg?: number;
  hasSaved100?: boolean;
  hasSaved250?: boolean;
  hasSaved500?: boolean;
  hasSaved1kg?: boolean;
  _dirtyPacks?: Partial<Record<PackKey, boolean>>;
  variants?: Array<{
    variantId: string;
    variantName: string;
    weight: number;
    unit: string;
    price: number;
    mrp: number;
    isDefault: boolean;
    availableStock: number;
  }>;
};

export function getCategoryDisplayName(catName?: string): string {
  if (!catName) return "Chopped Vegetables (Instant/Ready to cook)";
  const lower = catName.toLowerCase().trim();
  if (lower.includes("vegetables salads") || lower.includes("vegetables salad") || lower.includes("vegetable salad")) return "Vegetables salads";
  if (lower.includes("sprouts salads") || lower.includes("sprouts salad")) return "Sprouts salads";
  if (lower.includes("fruit salad") || lower.includes("fruit salads")) return "Fruit salad";
  if (lower.includes("fruit")) return "Chopped Fruits";
  if (lower.includes("sprout")) return "Sprouts (pre order only)";
  if (lower.includes("combo") || lower.includes("recipe") || lower.includes("kit")) return "Combo";
  return "Chopped Vegetables (Instant/Ready to cook)";
}

const CATEGORIES = [
  "All Categories",
  "Chopped Vegetables (Instant/Ready to cook)",
  "Chopped Fruits",
  "Sprouts (pre order only)",
  "Combo",
  "Fruit salad",
  "Sprouts salads",
  "Vegetables salads",
];

export default function AdminCatalogPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All Categories");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [uploadingImageId, setUploadingImageId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedSuccessId, setSavedSuccessId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Form State for Add / Deep Edit Modal
  const [formData, setFormData] = useState({
    name: "",
    tamilName: "",
    emoji: "",
    categoryName: "Chopped Vegetables (Instant/Ready to cook)",
    price: 30,
    mrp: 40,
    variantName: "500 g",
    unit: "g",
    stock: 100,
    imageUrl: "",
    shortDescription: "",
    isOrganic: false,
    isBestSeller: false,
    isFeatured: false,
    isFreshToday: false,
    isCutVegetable: false,
    customIngredients: [] as string[],
    newIngredientInput: "",
    price100: "" as number | "",
    mrp100: "" as number | "",
    price250: "" as number | "",
    mrp250: "" as number | "",
    price500: "" as number | "",
    mrp500: "" as number | "",
    price1kg: "" as number | "",
    mrp1kg: "" as number | "",
    price2kg: 249,
    mrp2kg: 310,
    suggested100: 15,
    suggested250: 35,
    suggested500: 65,
    suggested1kg: 120,
  });

  const showMessage = useCallback((text: string, type: "success" | "error") => {
    setStatusMessage({ text, type });
    setTimeout(() => setStatusMessage(null), 4000);
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/products", { cache: "no-store" });
      const data = await res.json();
      if (data.products && Array.isArray(data.products)) {
        setProducts(data.products);
      }
    } catch (err) {
      console.error("Failed to load products:", err);
      showMessage("Notice: Syncing products with Supabase DB...", "error");
    } finally {
      setLoading(false);
    }
  }, [showMessage]);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/admin/products", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (active && data.products && Array.isArray(data.products)) {
          setProducts(data.products);
        }
      })
      .catch((err) => {
        if (active) {
          console.error("Failed to load products:", err);
          showMessage("Notice: Syncing products with Supabase DB...", "error");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [showMessage]);

  const inferPackKey = (variantName?: string): PackKey | null => {
    const lower = (variantName || "").toLowerCase();
    if (/\b100\s*g\b/.test(lower)) return "100g";
    if (lower.includes("250")) return "250g";
    if (lower.includes("500")) return "500g";
    if (lower.includes("1 kg") || lower.includes("1kg")) return "1kg";
    return null;
  };

  // Inline edit handlers
  const handleInlineChange = (id: string, field: keyof Product, value: any) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next: Product = { ...p, [field]: value };
        const defPack = inferPackKey(p.variantName);
        if (defPack && (field === "price" || field === "mrp")) {
          const priceField = defPack === "100g" ? "price100" : defPack === "250g" ? "price250" : defPack === "500g" ? "price500" : "price1kg";
          const mrpField = defPack === "100g" ? "mrp100" : defPack === "250g" ? "mrp250" : defPack === "500g" ? "mrp500" : "mrp1kg";
          if (field === "price") next[priceField] = Number(value);
          if (field === "mrp") next[mrpField] = Number(value);
          next._dirtyPacks = { ...(p._dirtyPacks || {}), [defPack]: true };
        }
        return next;
      })
    );
  };

  const handlePackInlineChange = (
    id: string,
    pack: PackKey,
    field: "price100" | "price250" | "price500" | "price1kg",
    value: string
  ) => {
    const numVal = value.trim() === "" ? undefined : Number(value);
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const defPack = inferPackKey(p.variantName);
        const syncDefaultPrice = defPack === pack && numVal !== undefined && numVal > 0 ? { price: numVal } : {};
        return {
          ...p,
          ...syncDefaultPrice,
          [field]: numVal,
          _dirtyPacks: { ...(p._dirtyPacks || {}), [pack]: true },
        };
      })
    );
  };

  // Direct Per-Product Save Button Click
  const handleSaveProduct = async (product: Product) => {
    setSavingId(product.id);
    try {
      const payload: Record<string, unknown> = {
        name: product.name,
        tamilName: product.tamilName,
        price: product.price,
        mrp: product.mrp,
        stock: product.availableStock,
        categoryName: product.categoryName,
        variantName: product.variantName,
        imageUrl: product.imageUrl,
        isOrganic: product.isOrganic,
        isBestSeller: product.isBestSeller,
        isFreshToday: product.isFreshToday,
        isCutVegetable: product.isCutVegetable,
      };

      const packMap: Array<{
        key: PackKey;
        priceKey: "price100" | "price250" | "price500" | "price1kg";
        mrpKey: "mrp100" | "mrp250" | "mrp500" | "mrp1kg";
        savedKey: "hasSaved100" | "hasSaved250" | "hasSaved500" | "hasSaved1kg";
      }> = [
        { key: "100g", priceKey: "price100", mrpKey: "mrp100", savedKey: "hasSaved100" },
        { key: "250g", priceKey: "price250", mrpKey: "mrp250", savedKey: "hasSaved250" },
        { key: "500g", priceKey: "price500", mrpKey: "mrp500", savedKey: "hasSaved500" },
        { key: "1kg", priceKey: "price1kg", mrpKey: "mrp1kg", savedKey: "hasSaved1kg" },
      ];

      for (const spec of packMap) {
        const val = product[spec.priceKey];
        if ((product[spec.savedKey] || product._dirtyPacks?.[spec.key]) && val && val > 0) {
          payload[spec.priceKey] = Number(val);
          if (product[spec.mrpKey] && Number(product[spec.mrpKey]) >= Number(val)) {
            payload[spec.mrpKey] = Number(product[spec.mrpKey]);
          }
        }
      }

      const res = await fetch(`/api/v1/admin/products/${product.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        setSavedSuccessId(product.id);
        setTimeout(() => setSavedSuccessId(null), 3000);
        showMessage(`Saved "${product.name}" permanently to PostgreSQL DB!`, "success");
        await fetchProducts();
        router.refresh();
      } else {
        throw new Error(data.error || "Save failed");
      }
    } catch (err) {
      console.error("Single save error:", err);
      showMessage(`Save failed: ${(err as Error).message}`, "error");
    } finally {
      setSavingId(null);
    }
  };

  const [isModalUploading, setIsModalUploading] = useState(false);

  // Single Image Upload for a specific product row (auto-saves to Supabase DB)
  const handleSingleImageUpload = async (productId: string, file: File) => {
    setUploadingImageId(productId);
    const body = new FormData();
    body.append("file", file);

    try {
      const res = await fetch("/api/v1/admin/upload", {
        method: "POST",
        body,
      });
      const data = await res.json();
      if (data.url) {
        handleInlineChange(productId, "imageUrl", data.url);

        // Auto-save to Supabase DB immediately
        const target = products.find((p) => p.id === productId);
        if (target) {
          await handleSaveProduct({ ...target, imageUrl: data.url });
        }
        showMessage("Photo uploaded & saved to Supabase DB!", "success");
      } else {
        throw new Error(data.error || "Upload failed");
      }
    } catch (err) {
      showMessage("Photo upload failed: " + (err as Error).message, "error");
    } finally {
      setUploadingImageId(null);
    }
  };

  const handleOpenAddModal = () => {
    setEditingProduct(null);
    setFormData({
      name: "",
      tamilName: "",
      emoji: "",
      categoryName: selectedCategory !== "All Categories" ? selectedCategory : "Chopped Vegetables (Instant/Ready to cook)",
      price: 35,
      mrp: 45,
      variantName: "500 g",
      unit: "g",
      stock: 100,
      imageUrl: "",
      shortDescription: "",
      isOrganic: false,
      isBestSeller: false,
      isFeatured: true,
      isFreshToday: true,
      isCutVegetable: false,
      customIngredients: [],
      newIngredientInput: "",
      price100: "",
      mrp100: "",
      price250: "",
      mrp250: "",
      price500: 35,
      mrp500: 45,
      price1kg: "",
      mrp1kg: "",
      price2kg: 249,
      mrp2kg: 310,
      suggested100: 15,
      suggested250: 25,
      suggested500: 35,
      suggested1kg: 65,
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (p: Product) => {
    setEditingProduct(p);
    const isSalad =
      p.categoryName?.toLowerCase().includes("salad") ||
      p.name?.toLowerCase().includes("salad");

    const isCombo =
      p.categoryName?.toLowerCase().includes("combo") ||
      p.name?.toLowerCase().includes("combo") ||
      p.name?.toLowerCase().includes("pulav") ||
      p.name?.toLowerCase().includes("aviyal") ||
      p.name?.toLowerCase().includes("bisi") ||
      p.name?.toLowerCase().includes("biryani") ||
      p.name?.toLowerCase().includes("biriyani");

    let initialIngredients = p.customIngredients || [];
    if (initialIngredients.length === 0) {
      if (isCombo) {
        if (p.name.toLowerCase().includes("pulav")) {
          initialIngredients = [
            "Big Onion slices", "Tomato", "Chilli", "Grated Coconut", "Carrot",
            "Beans", "Peas", "Potato", "Ginger", "Garlic"
          ];
        } else if (p.name.toLowerCase().includes("aviyal")) {
          initialIngredients = [
            "Elephant Foot Yam", "Drumstick", "Carrot", "Beans", "Pusanikai",
            "Valaikai", "Avaraikai"
          ];
        } else if (p.name.toLowerCase().includes("bisi")) {
          initialIngredients = [
            "Small Onion", "Drumstick", "Carrot", "Beans", "Capsicum",
            "Peas", "Pusanikai (White or Yellow)", "Tomato", "Potato", "Brinjal"
          ];
        } else {
          initialIngredients = [
            "Big Onion slices", "Tomato", "Chilli", "Carrot", "Beans",
            "Peas", "Potato", "Ginger", "Garlic"
          ];
        }
      } else if (isSalad) {
        if (p.name.toLowerCase().includes("fruit")) {
          initialIngredients = [
            "Raspberry", "Blueberry", "Cranberry", "Strawberry", "Plums", "Guava",
            "Water melon", "Banana (yellow)", "Pine Apple", "Banana (brown)",
            "Grapes (green)", "Grapes (black)", "Apple", "Green Apple"
          ];
        } else if (p.name.toLowerCase().includes("sprout")) {
          initialIngredients = [
            "Cucumber", "Groundnut", "Green Mong Dal", "Black channa",
            "White channa", "Soya beans", "Green peas", "Horse gram"
          ];
        } else {
          initialIngredients = [
            "Cucumber", "Cabbage", "Corn", "Carrot", "Sliced beet root",
            "Brocoli", "Mango", "Tomato", "Big Onion", "Coriander leaves"
          ];
        }
      }
    }

    setFormData({
      name: p.name,
      tamilName: p.tamilName || "",
      emoji: p.emoji || "",
      categoryName: getCategoryDisplayName(p.categoryName),
      price: p.price,
      mrp: p.mrp,
      variantName: p.variantName || (isCombo ? "1 kg Pack" : "250 g"),
      unit: p.unit || (isCombo ? "kg" : "g"),
      stock: p.availableStock ?? 100,
      imageUrl: p.imageUrl || "",
      shortDescription: p.shortDescription || "",
      isOrganic: p.isOrganic,
      isBestSeller: p.isBestSeller,
      isFeatured: p.isFeatured,
      isFreshToday: p.isFreshToday,
      isCutVegetable: p.isCutVegetable,
      customIngredients: initialIngredients,
      newIngredientInput: "",
      price100: p.hasSaved100 && p.price100 ? p.price100 : "",
      mrp100: p.hasSaved100 && p.mrp100 ? p.mrp100 : "",
      price250: p.hasSaved250 && p.price250 ? p.price250 : "",
      mrp250: p.hasSaved250 && p.mrp250 ? p.mrp250 : "",
      price500: p.hasSaved500 && p.price500 ? p.price500 : "",
      mrp500: p.hasSaved500 && p.mrp500 ? p.mrp500 : "",
      price1kg: p.hasSaved1kg && p.price1kg ? p.price1kg : "",
      mrp1kg: p.hasSaved1kg && p.mrp1kg ? p.mrp1kg : "",
      price2kg: p.price2kg ?? (isCombo ? Math.round(p.price * 1.95) : 249),
      mrp2kg: p.mrp2kg ?? (isCombo ? Math.round(p.mrp * 1.95) : 310),
      suggested100: p.price100 ?? Math.max(10, Math.round(p.price * 0.25)),
      suggested250: p.price250 ?? Math.max(15, Math.round(p.price * 0.55)),
      suggested500: p.price500 ?? p.price,
      suggested1kg: p.price1kg ?? Math.round(p.price * 1.9),
    });
    setIsModalOpen(true);
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || formData.price <= 0) {
      showMessage("Please enter valid product name and price", "error");
      return;
    }

    const cleanBody: Record<string, unknown> = {
      ...formData,
      price100: formData.price100 !== "" && Number(formData.price100) > 0 ? Number(formData.price100) : undefined,
      mrp100: formData.mrp100 !== "" && Number(formData.mrp100) > 0 ? Number(formData.mrp100) : undefined,
      price250: formData.price250 !== "" && Number(formData.price250) > 0 ? Number(formData.price250) : undefined,
      mrp250: formData.mrp250 !== "" && Number(formData.mrp250) > 0 ? Number(formData.mrp250) : undefined,
      price500: formData.price500 !== "" && Number(formData.price500) > 0 ? Number(formData.price500) : undefined,
      mrp500: formData.mrp500 !== "" && Number(formData.mrp500) > 0 ? Number(formData.mrp500) : undefined,
      price1kg: formData.price1kg !== "" && Number(formData.price1kg) > 0 ? Number(formData.price1kg) : undefined,
      mrp1kg: formData.mrp1kg !== "" && Number(formData.mrp1kg) > 0 ? Number(formData.mrp1kg) : undefined,
    };

    setSubmitting(true);
    try {
      if (editingProduct) {
        const res = await fetch(`/api/v1/admin/products/${editingProduct.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cleanBody),
        });
        const data = await res.json();
        if (data.success) {
          showMessage("Product updated in Supabase DB!", "success");
          setIsModalOpen(false);
          await fetchProducts();
          router.refresh();
        } else {
          throw new Error(data.error || "Update failed");
        }
      } else {
        const res = await fetch("/api/v1/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cleanBody),
        });
        const data = await res.json();
        if (data.success) {
          showMessage("New product created in Supabase DB!", "success");
          setIsModalOpen(false);
          await fetchProducts();
          router.refresh();
        } else {
          throw new Error(data.error || "Create failed");
        }
      }
    } catch (err) {
      showMessage("Failed: " + (err as Error).message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete "${name}" from Supabase database?`)) return;

    try {
      const res = await fetch(`/api/v1/admin/products/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        showMessage(`Product "${name}" deleted!`, "success");
        setProducts((prev) => prev.filter((p) => p.id !== id));
        router.refresh();
      } else {
        throw new Error(data.error || "Delete failed");
      }
    } catch (err) {
      showMessage("Delete failed: " + (err as Error).message, "error");
    }
  };

  // Filter products category-wise
  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.tamilName && p.tamilName.includes(searchQuery)) ||
      (p.sku && p.sku.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesCategory =
      selectedCategory === "All Categories" ||
      getCategoryDisplayName(p.categoryName) === selectedCategory ||
      p.categoryName.toLowerCase().trim() === selectedCategory.toLowerCase().trim();

    return matchesSearch && matchesCategory;
  });

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      {/* Header Banner */}
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
              Supabase DB Connected
            </span>
            <span className="text-xs text-slate-500 font-mono">
              Total Products: {products.length}
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            Product & Stock Catalog Manager
          </h1>
          <p className="text-sm text-slate-600">
            Edit price, stock, images & click <strong>Save</strong> per product for instant Supabase & Storefront sync.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchProducts()}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-sm"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-emerald-700 transition"
          >
            <Plus className="h-4 w-4" />
            Add New Product
          </button>
        </div>
      </div>

      {/* Notification Toast */}
      {statusMessage && (
        <div
          className={`mb-4 flex items-center justify-between rounded-lg p-4 text-sm font-semibold shadow-sm ${
            statusMessage.type === "success"
              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
              : "bg-rose-50 text-rose-800 border border-rose-200"
          }`}
        >
          <span>{statusMessage.text}</span>
          <button onClick={() => setStatusMessage(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Category Tabs Bar */}
      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3">
          <div className="relative w-full">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by product name, Tamil name (தமிழ்), or SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-4 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            {CATEGORIES.map((cat) => {
              const count =
                cat === "All Categories"
                  ? products.length
                  : products.filter(
                      (p) =>
                        getCategoryDisplayName(p.categoryName) === cat ||
                        p.categoryName.toLowerCase().trim() === cat.toLowerCase().trim()
                    ).length;

              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                    selectedCategory === cat
                      ? "bg-emerald-700 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] ${
                      selectedCategory === cat
                        ? "bg-emerald-800 text-emerald-100"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Category Header Title */}
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">
          {selectedCategory} <span className="text-sm font-normal text-slate-500">({filteredProducts.length} items)</span>
        </h2>
        <span className="text-xs text-slate-400">Direct inline edits with per-product Save button</span>
      </div>

      {/* Products Table with Per-Product Save Button */}
      {loading ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white">
          <RefreshCw className="h-8 w-8 animate-spin text-emerald-600" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading category products from Supabase DB...</p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <Boxes className="h-10 w-10 text-slate-300" />
          <h3 className="mt-2 text-base font-bold text-slate-800">No products found in &quot;{selectedCategory}&quot;</h3>
          <p className="text-sm text-slate-500">Click &quot;Add New Product&quot; to add items to this category.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase font-bold text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Image & Product</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Gram Packs Pricing (₹)</th>
                  <th className="px-4 py-3.5">Default ₹ / MRP</th>
                  <th className="px-4 py-3.5">Stock</th>
                  <th className="px-4 py-3.5">Flags</th>
                  <th className="px-4 py-3.5 text-right">Save & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const isSaving = savingId === p.id;
                  const isSaved = savedSuccessId === p.id;
                  const isUploading = uploadingImageId === p.id;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/90 transition">
                      {/* Product Image & Name */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative group flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                            {isUploading ? (
                              <RefreshCw className="h-5 w-5 animate-spin text-emerald-600" />
                            ) : p.imageUrl ? (
                              <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" />
                            ) : (
                              <Boxes className="h-6 w-6 text-slate-300" />
                            )}
                            <label className="absolute inset-0 flex cursor-pointer items-center justify-center bg-slate-900/60 opacity-0 group-hover:opacity-100 transition text-white">
                              <Upload className="h-4 w-4" />
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploading}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleSingleImageUpload(p.id, f);
                                }}
                              />
                            </label>
                          </div>

                          <div className="space-y-1">
                            <input
                              type="text"
                              value={p.name}
                              onChange={(e) => handleInlineChange(p.id, "name", e.target.value)}
                              className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                            />
                            <input
                              type="text"
                              placeholder="Tamil Name (தமிழ்)"
                              value={p.tamilName || ""}
                              onChange={(e) => handleInlineChange(p.id, "tamilName", e.target.value)}
                              className="w-full rounded border border-slate-100 bg-slate-50 px-2 py-0.5 text-xs text-emerald-800 font-medium focus:bg-white focus:outline-none"
                            />
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="px-4 py-3">
                        <select
                          value={p.categoryName}
                          onChange={(e) => handleInlineChange(p.id, "categoryName", e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 focus:outline-none"
                        >
                          {CATEGORIES.filter((c) => c !== "All Categories").map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Gram Pack Prices (100g, 250g, 500g, 1kg) */}
                      <td className="px-4 py-3">
                        <div className="grid grid-cols-2 gap-1.5 min-w-[180px]">
                          {(
                            [
                              ["100g", "100g", "price100", "hasSaved100"],
                              ["250g", "250g", "price250", "hasSaved250"],
                              ["500g", "500g", "price500", "hasSaved500"],
                              ["1kg", "1kg", "price1kg", "hasSaved1kg"],
                            ] as const
                          ).map(([packKey, label, field, savedField]) => {
                            const isLive = Boolean(p[savedField]);
                            const isDirty = Boolean(p._dirtyPacks?.[packKey]);
                            const displayVal = isLive || isDirty ? (p[field] ?? "") : "";
                            return (
                              <div key={packKey} className="flex items-center gap-1">
                                <span
                                  className={`w-9 text-[10px] font-bold ${
                                    isLive || isDirty ? "text-emerald-800" : "text-slate-400"
                                  }`}
                                >
                                  {label}
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  placeholder={p[field] ? String(p[field]) : "₹"}
                                  value={displayVal}
                                  onChange={(e) => handlePackInlineChange(p.id, packKey, field, e.target.value)}
                                  className={`w-14 rounded border px-1.5 py-0.5 text-xs focus:border-emerald-500 focus:outline-none ${
                                    isLive || isDirty
                                      ? "border-emerald-300 bg-emerald-50/40 font-bold text-emerald-900"
                                      : "border-slate-200 bg-white text-slate-600"
                                  }`}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </td>

                      {/* Default Price & MRP */}
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1 w-24">
                          <div className="relative">
                            <span className="absolute left-2 top-1 text-[11px] font-bold text-slate-400">₹</span>
                            <input
                              type="number"
                              title="Default Selling Price"
                              value={p.price}
                              onChange={(e) => handleInlineChange(p.id, "price", Number(e.target.value))}
                              className="w-full rounded border border-slate-200 bg-white pl-5 pr-1.5 py-0.5 text-xs font-bold text-emerald-800 focus:border-emerald-500 focus:outline-none"
                            />
                          </div>
                          <div className="relative">
                            <span className="absolute left-2 top-1 text-[11px] text-slate-400">MRP</span>
                            <input
                              type="number"
                              title="Default MRP"
                              value={p.mrp}
                              onChange={(e) => handleInlineChange(p.id, "mrp", Number(e.target.value))}
                              className="w-full rounded border border-slate-200 bg-white pl-9 pr-1.5 py-0.5 text-[11px] text-slate-500 focus:border-emerald-500 focus:outline-none"
                            />
                          </div>
                        </div>
                      </td>

                      {/* Stock */}
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          value={p.availableStock}
                          onChange={(e) => handleInlineChange(p.id, "availableStock", Number(e.target.value))}
                          className={`w-20 rounded border px-2 py-1 text-xs font-bold focus:outline-none ${
                            p.availableStock > 20
                              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                              : p.availableStock > 0
                              ? "border-amber-300 bg-amber-50 text-amber-900"
                              : "border-rose-300 bg-rose-50 text-rose-900"
                          }`}
                        />
                      </td>

                      {/* Badges / Flags */}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => handleInlineChange(p.id, "isFreshToday", !p.isFreshToday)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                              p.isFreshToday ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400"
                            }`}
                          >
                            <Clock className="inline h-3 w-3" /> Fresh
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInlineChange(p.id, "isOrganic", !p.isOrganic)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                              p.isOrganic ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-400"
                            }`}
                          >
                            <Leaf className="inline h-3 w-3" /> Organic
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInlineChange(p.id, "isBestSeller", !p.isBestSeller)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                              p.isBestSeller ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400"
                            }`}
                          >
                            <Flame className="inline h-3 w-3" /> Hot
                          </button>
                        </div>
                      </td>

                      {/* Per-Product Save Button & Actions */}
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveProduct(p)}
                            disabled={isSaving}
                            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold shadow-sm transition ${
                              isSaved
                                ? "bg-emerald-700 text-white"
                                : "bg-emerald-600 text-white hover:bg-emerald-700"
                            } disabled:opacity-50`}
                          >
                            {isSaving ? (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : isSaved ? (
                              <>
                                <Check className="h-3.5 w-3.5" /> Saved!
                              </>
                            ) : (
                              <>
                                <Save className="h-3.5 w-3.5" /> Save
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(p)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            title="Advanced Edit Modal"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDelete(p.id, p.name)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete Product"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Advanced Edit / Add Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {editingProduct ? "Edit Product Details" : "Add New Product"}
                </h2>
                <p className="text-xs text-slate-500">Changes save directly into Supabase PostgreSQL database.</p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="mt-4 space-y-4">
              {/* Product Image Uploader Section */}
              <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-4">
                <label className="block text-xs font-bold text-emerald-900 uppercase">
                  Product Image (Supabase Storage)
                </label>
                <div className="mt-3 flex items-center gap-4">
                  <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                    {formData.imageUrl ? (
                      <img src={formData.imageUrl} alt="Preview" className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-3xl">{formData.emoji}</span>
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-700 transition w-fit">
                      {isModalUploading ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          Uploading Desktop Photo...
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4" />
                          Upload Photo from Desktop
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isModalUploading}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setIsModalUploading(true);
                            try {
                              const body = new FormData();
                              body.append("file", f);
                              const r = await fetch("/api/v1/admin/upload", { method: "POST", body });
                              const d = await r.json();
                              if (d.url) {
                                setFormData((prev) => ({ ...prev, imageUrl: d.url }));
                                showMessage("Desktop photo uploaded!", "success");
                              } else {
                                throw new Error(d.error || "Upload failed");
                              }
                            } catch (err) {
                              showMessage("Photo upload failed: " + (err as Error).message, "error");
                            } finally {
                              setIsModalUploading(false);
                            }
                          }
                        }}
                        className="hidden"
                      />
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">or URL:</span>
                      <input
                        type="text"
                        placeholder="https://..."
                        value={formData.imageUrl}
                        onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                        className="flex-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Names & Category */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Product Name (English) *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tamil Name (தமிழ்)</label>
                  <input
                    type="text"
                    value={formData.tamilName}
                    onChange={(e) => setFormData({ ...formData, tamilName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none font-medium"
                  />
                </div>
              </div>

              {/* Category & Emoji */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={formData.categoryName}
                    onChange={(e) => setFormData({ ...formData, categoryName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {CATEGORIES.filter((c) => c !== "All Categories").map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Emoji Icon</label>
                  <input
                    type="text"
                    value={formData.emoji}
                    onChange={(e) => setFormData({ ...formData, emoji: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Price, MRP, Stock & Variant */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Selling Price (₹) *</label>
                  <input
                    type="number"
                    required
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">MRP (₹)</label>
                  <input
                    type="number"
                    value={formData.mrp}
                    onChange={(e) => setFormData({ ...formData, mrp: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none text-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Stock Quantity</label>
                  <input
                    type="number"
                    value={formData.stock}
                    onChange={(e) => setFormData({ ...formData, stock: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Unit / Pack Size</label>
                  <input
                    type="text"
                    value={formData.variantName}
                    onChange={(e) => setFormData({ ...formData, variantName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Universal Pack Sizes & Independent Pricing Section (100g, 250g, 500g, 1kg) */}
              <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-950 flex items-center gap-1.5">
                      <Scale className="h-4 w-4 text-emerald-700" />
                      Pack Sizes &amp; Independent Pricing (100g, 250g, 500g, 1kg)
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            price100: formData.price100 || formData.suggested100,
                            mrp100: formData.mrp100 || Math.round(formData.suggested100 * 1.25),
                            price250: formData.price250 || formData.suggested250,
                            mrp250: formData.mrp250 || Math.round(formData.suggested250 * 1.25),
                            price500: formData.price500 || formData.suggested500,
                            mrp500: formData.mrp500 || Math.round(formData.suggested500 * 1.2),
                            price1kg: formData.price1kg || formData.suggested1kg,
                            mrp1kg: formData.mrp1kg || Math.round(formData.suggested1kg * 1.2),
                          })
                        }
                        className="text-[10px] font-bold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 px-2.5 py-1 rounded-full border border-emerald-300 transition"
                      >
                        Fill Suggested Weights
                      </button>
                      <span className="text-[10px] font-bold text-emerald-800 bg-white px-2 py-0.5 rounded-full border border-emerald-300">
                        PostgreSQL Live Sync
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* 100g */}
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
                      <span className="block text-xs font-black text-slate-800">100g Pack</span>
                      <span className="text-[10px] text-slate-500 block mb-2">Mini / Trial Pack</span>
                      <div className="space-y-1.5">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 block">Selling Price (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder={`e.g. ${formData.suggested100}`}
                            value={formData.price100}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                price100: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs font-black text-emerald-800 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block">MRP (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Optional"
                            value={formData.mrp100}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                mrp100: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 250g */}
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
                      <span className="block text-xs font-black text-slate-800">250g Pack</span>
                      <span className="text-[10px] text-slate-500 block mb-2">Standard Small</span>
                      <div className="space-y-1.5">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 block">Selling Price (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder={`e.g. ${formData.suggested250}`}
                            value={formData.price250}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                price250: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs font-black text-emerald-800 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block">MRP (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Optional"
                            value={formData.mrp250}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                mrp250: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 500g */}
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
                      <span className="block text-xs font-black text-slate-800">500g Pack</span>
                      <span className="text-[10px] text-slate-500 block mb-2">Medium Pack</span>
                      <div className="space-y-1.5">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 block">Selling Price (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder={`e.g. ${formData.suggested500}`}
                            value={formData.price500}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                price500: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs font-black text-emerald-800 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block">MRP (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Optional"
                            value={formData.mrp500}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                mrp500: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 1kg */}
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-xs">
                      <span className="block text-xs font-black text-slate-800">1 kg Pack</span>
                      <span className="text-[10px] text-slate-500 block mb-2">Family Pack</span>
                      <div className="space-y-1.5">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 block">Selling Price (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder={`e.g. ${formData.suggested1kg}`}
                            value={formData.price1kg}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                price1kg: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs font-black text-emerald-800 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 block">MRP (₹)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Optional"
                            value={formData.mrp1kg}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                mrp1kg: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Ingredients / Fruits Editor (Only for Salads / Combos) */}
                {(formData.categoryName.toLowerCase().includes("salad") ||
                  formData.name.toLowerCase().includes("salad") ||
                  formData.categoryName.toLowerCase().includes("combo") ||
                  formData.customIngredients.length > 0) && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-emerald-950 flex items-center gap-1.5">
                        <Boxes className="h-4 w-4 text-emerald-700" />
                        Salad Fruits / Ingredients ({formData.customIngredients.length} Items)
                      </h4>
                      <span className="text-[10px] text-slate-500">
                        Customers choose from these items
                      </span>
                    </div>

                    {/* Existing Items Chips */}
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 bg-white rounded-xl border border-slate-200 mb-2.5">
                      {formData.customIngredients.map((ing, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900 border border-emerald-300"
                        >
                          <span>{ing}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = formData.customIngredients.filter((_, i) => i !== idx);
                              setFormData({ ...formData, customIngredients: next });
                            }}
                            className="hover:text-rose-600 text-slate-400 font-bold ml-0.5"
                            title="Remove"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>

                    {/* Add new item input */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Add fruit or ingredient (e.g. Pomegranate, Custard Apple)..."
                        value={formData.newIngredientInput}
                        onChange={(e) => setFormData({ ...formData, newIngredientInput: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const trimmed = formData.newIngredientInput.trim();
                            if (trimmed && !formData.customIngredients.includes(trimmed)) {
                              setFormData({
                                ...formData,
                                customIngredients: [...formData.customIngredients, trimmed],
                                newIngredientInput: "",
                              });
                            }
                          }
                        }}
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const trimmed = formData.newIngredientInput.trim();
                          if (trimmed && !formData.customIngredients.includes(trimmed)) {
                            setFormData({
                              ...formData,
                              customIngredients: [...formData.customIngredients, trimmed],
                              newIngredientInput: "",
                            });
                          }
                        }}
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 shadow-xs flex items-center gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Item
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Short Description */}
              <div>
                <label className="block text-xs font-semibold text-slate-700">Short Description</label>
                <textarea
                  rows={2}
                  value={formData.shortDescription}
                  onChange={(e) => setFormData({ ...formData, shortDescription: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {/* Badges & Toggles */}
              <div className="flex flex-wrap gap-4 pt-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isFreshToday}
                    onChange={(e) => setFormData({ ...formData, isFreshToday: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Fresh Today
                </label>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isOrganic}
                    onChange={(e) => setFormData({ ...formData, isOrganic: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Organic
                </label>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isBestSeller}
                    onChange={(e) => setFormData({ ...formData, isBestSeller: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Bestseller
                </label>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isCutVegetable}
                    onChange={(e) => setFormData({ ...formData, isCutVegetable: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Cut Vegetable
                </label>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-md hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  {submitting ? "Saving to Supabase..." : editingProduct ? "Save Changes" : "Create Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
