import { ReactNode, useEffect, useMemo, useState } from "react";
import { Layout } from "@/components/layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useGetCatalogPreviewData, useGetProductTypesMaster, useListContentPages, exportCatalog } from "@workspace/api-client-react";

type CatalogPreviewData = {
  contentPages?: any[];
  categories?: any[];
  index?: any[];
  sections?: string[];
};
import { Download, Loader2, CheckCircle2, ChevronRight, ChevronLeft, Eye, Settings2, Printer, ArrowLeft, ChevronDown } from "lucide-react";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";

const normalizeKey = (value?: string | null) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const canonicalKey = (value?: string | null) => normalizeKey(value).replace(/s$/, "");

const matchesCategoryValue = (value?: string | null, target?: string | null) => {
  const left = normalizeKey(value);
  const right = normalizeKey(target);
  if (!left || !right) return false;
  return left === right || canonicalKey(left) === canonicalKey(right);
};

type SectionCardProps = {
  title: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
};

function SectionCard({ title, description, icon, actions, children }: SectionCardProps) {
  return (
    <Card className="rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-900/5">
      <div className="flex items-start justify-between gap-4 border-b border-slate-200/70 px-6 py-5">
        <div className="flex items-start gap-3">
          {icon ? (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
              {icon}
            </div>
          ) : null}
          <div>
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
          </div>
        </div>
        {actions}
      </div>
      <CardContent className="space-y-5 p-6">{children}</CardContent>
    </Card>
  );
}

type SelectionCardProps = {
  checked: boolean;
  title: string;
  description?: string;
  onCheckedChange: () => void;
  className?: string;
};

function SelectionCard({
  checked,
  title,
  description,
  onCheckedChange,
  className = "",
}: SelectionCardProps) {
  return (
    <label
      className={`group flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-all duration-200 ease-out ${
        checked
          ? "border-primary/40 bg-primary/5 shadow-sm shadow-primary/5"
          : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/60"
      } ${className}`}
    >
      <Checkbox checked={checked} onCheckedChange={onCheckedChange} className="mt-0.5 rounded-md" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        {description ? <p className="mt-1 text-xs text-slate-500">{description}</p> : null}
      </div>
    </label>
  );
}

export default function ExportCatalog() {
  const { data: contentPages } = useListContentPages();
  const { data: masterProductTypes } = useGetProductTypesMaster();
  const previewMutation = useGetCatalogPreviewData();
  const { toast } = useToast();

  const [searchParams] = useState(() => new URLSearchParams(window.location.search));
  const sourceCategory = searchParams.get("category");
  const appCategory = searchParams.get('appCategory');
  const brand = searchParams.get('brand');
  const productType = searchParams.get('productType');
  const isFromAllProducts = !sourceCategory || matchesCategoryValue(sourceCategory, "all");

  const activeSourceType = useMemo(() => {
    if (!masterProductTypes?.length) return null;
    const byProductType = productType && productType !== "all"
      ? masterProductTypes.find((type) => matchesCategoryValue(type.name, productType))
      : null;
    if (byProductType) return byProductType;

    if (!isFromAllProducts && sourceCategory) {
      return (
        masterProductTypes.find((type) => matchesCategoryValue(type.name, sourceCategory)) ||
        null
      );
    }

    return null;
  }, [masterProductTypes, productType, isFromAllProducts, sourceCategory]);

  const [step, setStep] = useState(1);
  const [selectedTypeNames, setSelectedTypeNames] = useState<string[]>([]);
  const [selectedContentPageIds, setSelectedContentPageIds] = useState<number[]>([]);
  const [includeIndexPages, setIncludeIndexPages] = useState(true);
  const [activeContentPreset, setActiveContentPreset] = useState<string | null>(null);
  const [hasInitializedTypes, setHasInitializedTypes] = useState(false);
  const [hasInitializedPages, setHasInitializedPages] = useState(false);

  const sortedContentPages = useMemo(() => {
    if (!Array.isArray(contentPages)) return [];
    return [...contentPages].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [contentPages]);

  const visibleContentPages = useMemo(() => {
    if (isFromAllProducts) return sortedContentPages;

    const sourceTypeName = activeSourceType?.name || sourceCategory || productType;
    return sortedContentPages.filter((page) => {
      const pageCategory = page.category || "all";
      return (
        matchesCategoryValue(pageCategory, "all") ||
        matchesCategoryValue(pageCategory, sourceTypeName)
      );
    });
  }, [sortedContentPages, isFromAllProducts, activeSourceType, sourceCategory, productType]);

  const allVisibleContentPageIds = useMemo(
    () => visibleContentPages.map((page) => page.id),
    [visibleContentPages],
  );

  const getDefaultPageIdsForType = (typeName: string) =>
    visibleContentPages
      .filter(
        (page) =>
          matchesCategoryValue(page.category, "all") ||
          matchesCategoryValue(page.category, typeName),
      )
      .map((page) => page.id);

  useEffect(() => {
    if (hasInitializedTypes || !masterProductTypes?.length) return;

    if (isFromAllProducts) {
      setSelectedTypeNames(masterProductTypes.map((type) => type.name));
    } else if (activeSourceType?.name) {
      setSelectedTypeNames([activeSourceType.name]);
    } else if (productType && productType !== "all") {
      setSelectedTypeNames([productType]);
    }

    setIncludeIndexPages(true);
    setHasInitializedTypes(true);
  }, [
    hasInitializedTypes,
    masterProductTypes,
    isFromAllProducts,
    activeSourceType,
    productType,
  ]);

  useEffect(() => {
    if (hasInitializedPages || !hasInitializedTypes || !Array.isArray(contentPages)) return;

    if (isFromAllProducts) {
      setSelectedContentPageIds(allVisibleContentPageIds);
      setActiveContentPreset("preset-all-pages");
      setHasInitializedPages(true);
      return;
    }

    const sourceTypeName = activeSourceType?.name || sourceCategory || productType;
    const defaultPageIds = sourceTypeName
      ? getDefaultPageIdsForType(sourceTypeName)
      : allVisibleContentPageIds;
    setSelectedContentPageIds(defaultPageIds);
    setActiveContentPreset(
      sourceTypeName ? `preset-default-${normalizeKey(sourceTypeName)}` : "preset-default",
    );
    setHasInitializedPages(true);
  }, [
    hasInitializedPages,
    hasInitializedTypes,
    contentPages,
    isFromAllProducts,
    allVisibleContentPageIds,
    activeSourceType,
    sourceCategory,
    productType,
  ]);

  const [previewData, setPreviewData] = useState<CatalogPreviewData | null>(null);
  const [customPageContents, setCustomPageContents] = useState<Record<number, string>>({});
  const [fixedPageContents, setFixedPageContents] = useState<{ firstPage: string; footerPage: string }>({
    firstPage: "",
    footerPage: "",
  });
  const [isDone, setIsDone] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isContentChecklistOpen, setIsContentChecklistOpen] = useState(false);
  const PRODUCTS_PER_PAGE = 6;
  const INDEX_ROWS_PER_PAGE = 30;

  const totalSheets = useMemo(() => {
    if (!previewData) return 0;
    const contentCount = previewData.contentPages?.length || 0;
    const cats = previewData.categories || [];
    const catSheets = cats.reduce((acc, cat) => acc + Math.max(1, Math.ceil(cat.products.length / PRODUCTS_PER_PAGE)), 0);
    
    let indexSheets = 0;
    let detailSheets = 0;
    if (includeIndexPages) {
        let totalTOCRows = 0;
        cats.forEach(cat => {
          totalTOCRows += 1; // Product Type
          const appCats = new Set(cat.products?.map((p: any) => p.applicationCategory || "General"));
          totalTOCRows += appCats.size; // App Categories
          const brandEntries = new Set();
          cat.products?.forEach((p: any) => brandEntries.add(`${p.applicationCategory}-${p.brandName}`));
          totalTOCRows += brandEntries.size; // Brands within app categories
        });
        indexSheets = Math.max(1, Math.ceil(totalTOCRows / 24));
        
        let totalDetailSheetsCount = 0;
        cats.forEach(cat => {
            let rowsInType = 1; // Type header
            const appCats = new Set(cat.products?.map((p: any) => p.applicationCategory || "General"));
            rowsInType += appCats.size;
            const brandsByCat = new Set(cat.products?.map((p: any) => p.brandName || "Other"));
            rowsInType += (brandsByCat.size * 2);
            rowsInType += (cat.products?.length || 0);
            totalDetailSheetsCount += Math.max(1, Math.ceil(rowsInType / 15));
        });
        detailSheets = totalDetailSheetsCount;
    }
    
    return 2 + contentCount + indexSheets + detailSheets + catSheets;
  }, [previewData, includeIndexPages]);

  const wrapExternalHtmlForSheet = (htmlText: string) => {
    if (htmlText.includes('<div id="root"></div>')) {
      throw new Error("Vite SPA Fallback - File truly missing");
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, "text/html");

    doc.querySelectorAll("img").forEach((img) => {
      const src = img.getAttribute("src");
      if (!src || src.startsWith("http") || src.startsWith("data:")) return;
      img.setAttribute("src", window.location.origin + (src.startsWith("/") ? src : `/${src}`));
    });

    const styles = Array.from(doc.querySelectorAll("style"))
      .map((styleTag) => styleTag.textContent || "")
      .join("\n");
    const container = doc.querySelector(".custom-page-container") || doc.body;

    return `
      <style>
        ${styles}
        .custom-page-container { max-width: 100% !important; margin: 0 !important; box-shadow: none !important; background: transparent !important; }
        .custom-content-wrapper img { max-width: 100%; height: auto; }
      </style>
      <div class="custom-content-wrapper">
        ${container.innerHTML}
      </div>
    `;
  };

  const loadExternalSheetHtml = async (path: string) => {
    const res = await fetch(path);
    if (!res.ok) throw new Error("Not found");
    const htmlText = (await res.text()).replace(/\{\{YEAR\}\}/g, String(new Date().getFullYear()));
    return wrapExternalHtmlForSheet(htmlText);
  };

  const toggleType = (typeName: string) => {
    setSelectedTypeNames((prev) =>
      prev.includes(typeName)
        ? prev.filter((name) => name !== typeName)
        : [...prev, typeName],
    );
  };

  const toggleContentPage = (pageId: number) => {
    setActiveContentPreset(null);
    setSelectedContentPageIds((prev) =>
      prev.includes(pageId) ? prev.filter((id) => id !== pageId) : [...prev, pageId],
    );
  };

  const applyContentPreset = (presetKey: string, pageIds: number[]) => {
    if (activeContentPreset === presetKey) {
      setActiveContentPreset(null);
      setSelectedContentPageIds([]);
      return;
    }
    setActiveContentPreset(presetKey);
    setSelectedContentPageIds(Array.from(new Set(pageIds)));
  };

  const goToPreview = () => {
    if (selectedTypeNames.length === 0) {
      toast({ title: "Select at least one category", variant: "destructive" });
      return;
    }

    const sections = [
      ...(selectedContentPageIds.length > 0 ? ["content"] : []),
      ...selectedContentPageIds.map((id) => `content-page-${id}`),
      ...(includeIndexPages ? ["index"] : []),
      ...selectedTypeNames.map((name) => `type-${name}`),
    ];

    previewMutation.mutate(
      { data: { 
          sections, 
          applicationCategory: appCategory || undefined, 
          brandName: brand || undefined, 
          productType: selectedTypeNames[0] || (productType || undefined),
      } },
      {
        onSuccess: async (data) => {
          const contents: Record<number, string> = {};
          const fixedPages = { firstPage: "", footerPage: "" };

          if (data.contentPages) {
            for (const page of data.contentPages) {
              if (page.type === 'custom') {
                const customSlug = (page as any).slug || normalizeKey(page.title) || `page-${page.id}`;
                try {
                  const res = await fetch(`/custom-pages/${customSlug}.html`);
                  if (res.ok) {
                    const htmlText = await res.text();
                    contents[page.id] = wrapExternalHtmlForSheet(htmlText);
                  } else {
                    throw new Error('Not found');
                  }
                } catch (e) {
                  contents[page.id] = `<div style="padding: 40px; text-align: center; border: 2px dashed #f43f5e; border-radius: 8px; margin: 20px; font-family: sans-serif; background: #fff1f2;">
                    <h2 style="color: #e11d48; margin-bottom: 15px;">Warning: Custom Page Missing</h2>
                    <p style="color: #334155; line-height: 1.6;">The preview engine attempted to load the manual HTML file for <strong>${page.title}</strong>, but the file doesn't exist.</p>
                    <p style="color: #334155; line-height: 1.6;">To fix this, please explicitly create a file named exactly: <br/><strong style="color: #e11d48; font-size: 16px;">public/custom-pages/${customSlug}.html</strong></p>
                  </div>`;
                }
              }
            }
          }

          try {
            fixedPages.firstPage = await loadExternalSheetHtml("/cover-pages/first-page.html");
          } catch (e) {
            fixedPages.firstPage = `<div style="padding: 40px; text-align: center; border: 2px dashed #f43f5e; border-radius: 8px; margin: 20px; font-family: sans-serif; background: #fff1f2;">
              <h2 style="color: #e11d48; margin-bottom: 15px;">Warning: First Page Missing</h2>
              <p style="color: #334155; line-height: 1.6;">The fixed first page file could not be loaded.</p>
              <p style="color: #334155; line-height: 1.6;">Expected file: <br/><strong style="color: #e11d48; font-size: 16px;">public/cover-pages/first-page.html</strong></p>
            </div>`;
          }

          try {
            fixedPages.footerPage = await loadExternalSheetHtml("/cover-pages/Footer.html");
          } catch (e) {
            fixedPages.footerPage = `<div style="padding: 40px; text-align: center; border: 2px dashed #f43f5e; border-radius: 8px; margin: 20px; font-family: sans-serif; background: #fff1f2;">
              <h2 style="color: #e11d48; margin-bottom: 15px;">Warning: Footer Page Missing</h2>
              <p style="color: #334155; line-height: 1.6;">The fixed footer page file could not be loaded.</p>
              <p style="color: #334155; line-height: 1.6;">Expected file: <br/><strong style="color: #e11d48; font-size: 16px;">public/cover-pages/Footer.html</strong></p>
            </div>`;
          }

          setCustomPageContents(contents);
          setFixedPageContents(fixedPages);
          setPreviewData(data);
          setStep(2);
          setIsDone(false);
        },
        onError: (err: any) => toast({ title: "Failed to load preview", description: err.message, variant: "destructive" })
      }
    );
  };

  const contentPresetOptions = useMemo(() => {
    const options: Array<{ key: string; label: string; pageIds: number[] }> = [
      { key: "preset-all-pages", label: "Select All Pages", pageIds: allVisibleContentPageIds },
    ];

    if (isFromAllProducts) {
      for (const type of masterProductTypes || []) {
        const pageIds = getDefaultPageIdsForType(type.name);
        if (pageIds.length > 0) {
          options.push({
            key: `preset-default-${normalizeKey(type.name)}`,
            label: `Select Default ${type.name} Pages`,
            pageIds,
          });
        }
      }
    } else {
      const sourceTypeName = activeSourceType?.name || sourceCategory || productType || "Category";
      const pageIds = getDefaultPageIdsForType(sourceTypeName);
      options.push({
        key: `preset-default-${normalizeKey(sourceTypeName)}`,
        label: `Select Default ${sourceTypeName} Pages`,
        pageIds,
      });
    }

    return options.filter((option) => option.pageIds.length > 0);
  }, [
    allVisibleContentPageIds,
    isFromAllProducts,
    masterProductTypes,
    activeSourceType,
    sourceCategory,
    productType,
    visibleContentPages,
  ]);

  const buildPrintHTML = (data: CatalogPreviewData, options: { forBrowser?: boolean, includeScript?: boolean, bodyOnly?: boolean } = {}): string => {
    const { forBrowser = false, includeScript = false, bodyOnly = false } = options;
    const cats = data.categories || [];
    const contentPages = data.contentPages || [];
    const indexData = data.index || [];
    const showContent = contentPages.length > 0;
    const showIndex = includeIndexPages && indexData.length > 0;

    const styles = `
      @page { size: A4; margin: 0; }
      * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; }
      body { font-family: 'Inter', Arial, sans-serif; font-size: 10pt; color: #1a1a1a; background: white; line-height: 1.5; -webkit-font-smoothing: antialiased; }
      .sheet { 
        background: white; 
        box-shadow: none; 
        margin: 0 auto;
        padding: 12mm 12mm 22mm 12mm;
        width: 210mm;
        height: 297mm;
        position: relative;
        overflow: visible;
        display: block;
        page-break-after: always;
        break-after: page;
      }
      .page-break { page-break-after: always; break-after: page; }
      [data-printable="true"] { width: 210mm !important; height: 297mm !important; }
      
      /* Cover */
      .cover { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 260mm; text-align: center; }
      .cover-brand { font-size: 60pt; font-weight: 900; color: #006eb3; letter-spacing: -3px; }
      .cover-line { width: 80px; height: 5px; background: #006eb3; margin: 16px auto; }
      .cover-title { font-size: 22pt; font-weight: 700; color: #1e293b; }
      .cover-sub { font-size: 12pt; color: #475569; margin-top: 8px; }
      .cover-year { font-size: 14pt; color: #006eb3; font-weight: 700; margin-top: 24px; }
 
      /* Sections */
      .section-title { font-size: 18pt; font-weight: 700; color: #006eb3; border-bottom: 3px solid #006eb3; padding-bottom: 4mm; margin-bottom: 4mm; }
      .content-item { margin-bottom: 10mm; }
      .content-item h3 { font-size: 16pt; margin-bottom: 4mm; color: #1e293b; }
      .content-img { width: 100%; height: 100mm; object-fit: contain; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 4mm; margin-bottom: 6mm; }
      .content-html { line-height: 1.6; color: #475569; }
 
      /* Index Table */
      .index-table { width: 100%; border-collapse: collapse; font-size: 9pt; }
      .index-table th { background: #006eb3; color: white; padding: 8px; text-align: left; }
      .index-table td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
      .index-table tr:nth-child(even) td { background: #f8fafc; }
      .index-table th.page-col, .index-table td.page-col { width: 70px; text-align: center; }
 
      /* Category Pages Modern UI */
      .cat-section { margin-top: 2mm; text-align: center; }
      .series-title { font-size: 14pt; color: #006eb3; font-weight: 900; letter-spacing: 1.2px; margin-bottom: 3mm; text-transform: uppercase; }
      .brand-banner-container { display: flex; justify-content: center; margin-bottom: 4mm; }
      .brand-banner { 
        background: #006eb3; 
        color: white; 
        padding: 8px 35px; 
        font-weight: 800; 
        font-size: 10pt; 
        position: relative; 
        clip-path: polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0% 100%);
        text-transform: uppercase;
        max-width: 95%;
        margin: 0 auto;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        word-break: break-word;
        min-height: 9mm;
      }

      .product-grid { 
        display: block; 
        width: 100%; 
        padding: 0; 
        margin-top: 2mm;
        text-align: left;
      }
      .product-grid::after { content: ""; display: table; clear: both; }

      .product-card { 
        display: inline-block;
        vertical-align: top;
        width: 80mm; 
        height: 60mm;
        margin: 5mm;
        position: relative; 
        border: 1.5px solid #006eb3; 
        border-radius: 12px; 
        padding-top: 2mm;
        background: white;
        overflow: visible;
        page-break-inside: avoid;
        break-inside: avoid;
        text-align: left;
      }
      .kcpl-code-label { 
            position: absolute;
    left: -1mm;
    top: 20%;
    background: #006eb3;
    color: white;
    padding: 0 15px;
    font-weight: 950;
    font-size: 10pt;
    box-shadow: 3px 3px 8px rgba(0, 0, 0, 0.2);
    z-index: 10;
    text-align: left;
    line-height: 8.5mm;
    height: 8.5mm;
    display: block;
    min-width: 25mm;

      }
      .product-img-box { width: 95%; height: 32mm; min-height: 32mm; display: flex; align-items: center; justify-content: center; margin-bottom: 1mm; }
      .product-img { max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; }
      .product-detail-footer { 
        width: 100%; 
        background: #006eb3; 
        color: white; 
        padding: 2.5mm 3.5mm; 
        border-radius: 0 0 10.5px 10.5px; 
        text-align: left; 
        font-size: 7.5pt;
        line-height: 1.4;
        position: absolute;
        bottom: 0;
        left: 0;
        height: 22mm;
        display: block;
      }
      .product-detail-footer div { 
        overflow: visible; 
        white-space: normal; 
        word-break: break-word;
        padding-bottom: 2px;
      }
      .detail-label { font-weight: 900; opacity: 1; margin-right: 4px; color: #fff; }
 
      /* TOC Styles */
      .toc-cat-row { display: flex; justify-content: space-between; align-items: baseline; margin-top: 5mm; margin-bottom: 3mm; color: #006eb3; font-weight: 800; font-size: 13pt; text-transform: uppercase; }
      .toc-cat-dots { flex: 1; border-bottom: 2px dotted #cbd5e1; margin: 0 12px; position: relative; top: -5px; }
      
      .toc-app-row { display: flex; justify-content: space-between; align-items: baseline; margin-left: 0px; margin-top: 3mm; margin-bottom: 2mm; color: #249ed1; font-weight: 700; font-size: 11pt; text-transform: uppercase; }
      .toc-app-dots { flex: 1; border-bottom: 1.5px dotted #e2e8f0; margin: 0 10px; position: relative; top: -5px; }

      .toc-brand-row { display: flex; justify-content: space-between; align-items: baseline; margin-left: 20px; margin-bottom: 2mm; font-size: 10.5pt; font-weight: 700; text-transform: uppercase; color:#1e293b;}
      .toc-brand-dots { flex: 1; border-bottom: 1px dotted #e2e8f0; margin: 0 10px; position: relative; top: -5px; }
      
      .toc-page { color: #006eb3; font-weight: 800; min-width: 60px; text-align: right; font-family: 'Courier New', monospace; font-size: 11pt; }

      /* Detail Index Styles (Blue SKU List) */
      .detail-table-teal { width: 100%; border-collapse: collapse; margin-bottom: 8mm; }
      .detail-table-teal th { background: #006eb3; color: white; padding: 4mm 4mm; text-align: left; font-size: 9pt; text-transform: uppercase; border-right: 1px solid rgba(255,255,255,0.2); }
      .detail-table-teal td { padding: 4mm 4mm; border-bottom: 1px solid #f1f5f9; font-size: 9pt; color: #1e293b; vertical-align: top; font-weight: 600; word-break: break-word; line-height: 1.6; }
      .detail-table-teal .page-col { text-align: center; width: 70px; font-weight: 700; color: #006eb3; border-left: 1px solid #f1f5f9; }
      .detail-table-teal .adaptable-col { font-weight: 700; color: #1e293b; }
      .detail-table-teal tr:hover td { background: #f8fafc; }
 
      .detail-type-banner { background: #006eb3; color: white; padding: 10px 15px; font-weight: 800; font-size: 16pt; margin: 5mm 0 3mm 0; border-radius: 4px; text-transform: uppercase; }
      .detail-app-subtitle { color: #006eb3; font-weight: 800; font-size: 12pt; margin: 6mm 0 3mm 5px; text-transform: uppercase; border-left: 4px solid #006eb3; padding-left: 10px; line-height: 1.4; }
      .detail-brand-badge { background: #006eb3; color: white; padding: 4px 12px; font-weight: 700; font-size: 10pt; display: inline-block;margin-top: 3mm; text-transform: uppercase; }
      .detail-repeat-header th { background: #006eb3; color: white; padding: 7px 10px; text-align: left; font-size: 7.5pt; text-transform: uppercase; border-right: 1px solid #3b82f6; font-weight: 800; }
 
      .footer { 
        position: absolute; 
        bottom: 8mm; 
        left: 15mm; 
        right: 15mm; 
        font-size: 8pt; 
        color: #94a3b8; 
        border-top: 1px solid #f1f5f9; 
        padding-top: 3mm; 
        z-index: 100;
        display: table;
        width: 180mm;
      }
      .footer > span { display: table-cell; vertical-align: middle; width: 33.33%; }
      .footer-left { text-align: left; }
      .footer-center { text-align: center; font-weight: 700; color: #006eb3; }
      .footer-right { text-align: right; }
      
      .page-number-box { font-weight: 700; color: #006eb3; text-align:center;}
    `;

    const PRODUCTS_PER_PAGE = 6;
    const INDEX_ROWS_PER_PAGE = 30;

    const chunkArray = <T,>(arr: T[], size: number): T[][] => {
      const chunks: T[][] = [];
      for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
      }
      return chunks;
    };

    // Track dynamic pagination
    let globalPageCounter = 0;
    
    // 1. Fixed First Page
    globalPageCounter++;
    const firstPageNo = globalPageCounter;

    // 2. Content Pages
    const contentPageMappings = contentPages.map(page => {
      globalPageCounter++;
      return { ...page, pageNum: globalPageCounter };
    });

    // 4. Category Pages Mapping (Preliminary)
    const categoryMappings = cats.map(cat => {
      const productChunks = chunkArray(cat.products, PRODUCTS_PER_PAGE);
      return { ...cat, productChunks };
    });

    // 3. Table of Contents (TOC) - Preliminary structure to get page count
    const tocRowsRaw: any[] = [];
    categoryMappings.forEach(cat => {
      const brands = Array.from(new Set(cat.products.map((p: any) => (p.brandName || "Other").toUpperCase()))).sort();
      tocRowsRaw.push({ type: 'cat', name: cat.name });
      brands.forEach(b => tocRowsRaw.push({ type: 'brand', name: b }));
    });

    const indexChunksRaw = chunkArray(tocRowsRaw, 24);
    const indexPageCount = (showIndex && indexChunksRaw.length > 0) ? indexChunksRaw.length : 0;
    const indexStartPage = globalPageCounter + 1;
    globalPageCounter += indexPageCount;

    // 4. Product Detail Index Calculation - Grouped by Category to force per-type page breaks
    const detailChunks: any[][] = [];
    categoryMappings.forEach(cat => {
      const rowsForType: any[] = [];
      rowsForType.push({ type: 'type', name: cat.name });
      
      const prodsInCat = cat.products || [];
      const appCats = Array.from(new Set(prodsInCat.map((p: any) => (p.applicationCategory || "General").toUpperCase()))).sort();
      
      appCats.forEach((appCat: string) => {
        rowsForType.push({ type: 'appCat', name: appCat });
        const brands = Array.from(new Set(prodsInCat.filter((p: any) => (p.applicationCategory || "General").toUpperCase() === appCat).map((p: any) => (p.brandName || "Other").toUpperCase()))).sort();
        
        brands.forEach((brand: string) => {
          rowsForType.push({ type: 'brand', name: brand });
          const prods = prodsInCat.filter((p: any) => (p.applicationCategory || "General").toUpperCase() === appCat && (p.brandName || "Other").toUpperCase() === brand);
          prods.forEach((p: any) => rowsForType.push({ type: 'product', ...p }));
        });
      });

      const chunksForType = chunkArray(rowsForType, 15);
      // Attach the type name to each chunk for the header
      chunksForType.forEach((chunk, i) => {
        (chunk as any).typeName = cat.name;
        (chunk as any).partInfo = chunksForType.length > 1 ? `(Part ${i + 1})` : '';
      });
      detailChunks.push(...chunksForType);
    });

    const detailPageCount = (showIndex && detailChunks.length > 0) ? detailChunks.length : 0;
    const detailStartPage = globalPageCounter + 1;
    globalPageCounter += detailPageCount;

    // 5. Final Category Paging
    let currentCatPage = globalPageCounter + 1;
    const categoryPageMap = new Map<any, number>();
    const finalCategoryMappings = categoryMappings.map(cat => {
      const startPage = currentCatPage;
      categoryPageMap.set(cat.id, startPage);
      currentCatPage += cat.productChunks.length;
      return { ...cat, startPage };
    });
    const footerPageNo = currentCatPage;

    // 6. Build Final TOC with Ranges
    const tocRows: any[] = [];
    finalCategoryMappings.forEach(cat => {
      // Product Type (Type Level)
      const catRange = cat.productChunks.length > 1 
        ? `${cat.startPage} - ${cat.startPage + cat.productChunks.length - 1}`
        : `${cat.startPage}`;
      tocRows.push({ type: 'type', name: cat.name, range: catRange });

      // Application Category Level
      const prodsByType = cat.products || [];
      const appCats = Array.from(new Set(prodsByType.map((p: any) => (p.applicationCategory || "General").toUpperCase()))).sort();

      appCats.forEach(appCat => {
        // Calculate range for this appCat
        let aMin = Infinity, aMax = -Infinity;
        cat.productChunks.forEach((chunk: any[], chunkIdx: number) => {
          if (chunk.some(p => (p.applicationCategory || "General").toUpperCase() === appCat)) {
            const pg = cat.startPage + chunkIdx;
            if (pg < aMin) aMin = pg;
            if (pg > aMax) aMax = pg;
          }
        });
        const appCatRange = aMin === aMax ? `${aMin}` : `${aMin} - ${aMax}`;
        tocRows.push({ type: 'appCat', name: appCat, range: appCatRange });

        // Brand Level within AppCat
        const brands = Array.from(new Set(prodsByType.filter((p: any) => (p.applicationCategory || "General").toUpperCase() === appCat).map((p: any) => (p.brandName || "Other").toUpperCase()))).sort();
        
        brands.forEach(brand => {
          let bMin = Infinity, bMax = -Infinity;
          cat.productChunks.forEach((chunk: any[], chunkIdx: number) => {
            if (chunk.some(p => (p.applicationCategory || "General").toUpperCase() === appCat && (p.brandName || "Other").toUpperCase() === brand)) {
              const pg = cat.startPage + chunkIdx;
              if (pg < bMin) bMin = pg;
              if (pg > bMax) bMax = pg;
            }
          });
          const brandRange = bMin === bMax ? `${bMin}` : `${bMin} - ${bMax}`;
          tocRows.push({ type: 'brand', name: brand, range: brandRange });
        });
      });
    });

    const indexChunks = chunkArray(tocRows, 24);

    const resolveUrl = (url?: string) => {
      if (!url) return '';
      if (url.startsWith('http') || url.startsWith('data:')) return url;
      return window.location.origin + (url.startsWith('/') ? url : '/' + url);
    };

    const firstPageContent = fixedPageContents.firstPage || `<div style="padding: 40px; text-align: center; border: 2px dashed #f43f5e; border-radius: 8px; margin: 20px; font-family: sans-serif; background: #fff1f2;">
      <h2 style="color: #e11d48; margin-bottom: 15px;">Warning: First Page Missing</h2>
      <p style="color: #334155; line-height: 1.6;">Unable to load <strong>public/cover-pages/first-page.html</strong>.</p>
    </div>`;
    const footerPageContent = fixedPageContents.footerPage || `<div style="padding: 40px; text-align: center; border: 2px dashed #f43f5e; border-radius: 8px; margin: 20px; font-family: sans-serif; background: #fff1f2; ">
      <h2 style="color: #e11d48; margin-bottom: 15px;">Warning: Footer Page Missing</h2>
      <p style="color: #334155; line-height: 1.6;">Unable to load <strong>public/cover-pages/Footer.html</strong>.</p>
    </div>`;

    const mainBody = `
      <div class="sheet">
        ${firstPageContent}
        <div class="footer">
          <span class="footer-left">KCPL © ${new Date().getFullYear()}</span>
          <span class="footer-center">${firstPageNo}</span>
          <span class="footer-right">WWW.KCPLAUTO.COM</span>
        </div>
      </div>

      ${showContent && contentPageMappings.length > 0 ? contentPageMappings.map(page => {
        if (page.type === 'custom') {
          return `
          <div class="sheet page-break">
            ${customPageContents[page.id] || ''}
            <div class="footer">
              <span class="footer-left">KCPL Catalog</span>
              <span class="footer-center">${page.pageNum}</span>
              <span class="footer-right">WWW.KCPLAUTO.COM</span>
            </div>
          </div>
          `;
        }
        return `
          <div class="sheet page-break">
            <h2 class="section-title">${page.title}</h2>
            <div class="content-item">
              ${page.imageUrl ? `<img src="${resolveUrl(page.imageUrl)}" class="content-img">` : ''}
              <div class="content-html">${page.content || ''}</div>
            </div>
            <div class="footer">
              <span class="footer-left">KCPL Catalog</span>
              <span class="footer-center">${page.pageNum}</span>
              <span class="footer-right">WWW.KCPLAUTO.COM</span>
            </div>
          </div>
        `;
      }).join('') : ''}

      ${showIndex && indexChunks.length > 0 ? indexChunks.map((chunk: any[], idx: number) => `
        <div class="sheet page-break">
          <div class="section-title">
            <span>INDEX</span>
          </div>
          
          <div class="toc-body">
            ${chunk.map(row => {
              if (row.type === 'type') {
                return `
                  <div class="toc-cat-row">
                    <span>${row.name}</span>
                    <div class="toc-cat-dots"></div>
                    
                  </div>
                `;
              }
              if (row.type === 'appCat') {
                return `
                  <div class="toc-app-row">
                    <span>| ${row.name}</span>
                    <div class="toc-app-dots"></div>
                    <span class="toc-page">${row.range}</span>
                  </div>
                `;
              }
              return `
                <div class="toc-brand-row">
                  <span>${row.name}</span>
                  <div class="toc-brand-dots"></div>
                  <span class="toc-page">${row.range}</span>
                </div>
              `;
            }).join('')}
          </div>

          <div class="footer">
            <span class="footer-left">KCPL Catalog</span>
            <span class="footer-center">${indexStartPage + idx}</span>
            <span class="footer-right">WWW.KCPLAUTO.COM</span>
          </div>
        </div>
      `).join('') : ''}

      ${showIndex && detailChunks.length > 0 ? detailChunks.map((chunk: any[], idx: number) => {
        const typeName = (chunk as any).typeName?.toUpperCase() || '';
        const isCondenser = typeName.includes('CONDENSER');
        const colCount = isCondenser ? 4 : 5;

        return `
          <div class="sheet page-break">
            <h2 class="section-title">${(chunk as any).typeName} - Detail Index ${(chunk as any).partInfo}</h2>
            
            <table class="detail-table-teal">
              <tbody>
                ${chunk.map(row => {
                  if (row.type === 'type') return '';
                  if (row.type === 'appCat') {
                    return `<tr><td colspan="${colCount}" style="border: none; padding: 0;"><div class="detail-app-subtitle">${row.name}</div></td></tr>`;
                  }
                  if (row.type === 'brand') {
                    return `
                      <tr><td colspan="${colCount}" style="border: none; padding: 10px 0 0 0;"><div class="detail-brand-badge">${row.name}</div></td></tr>
                      <tr class="detail-repeat-header">
                        <th style="width: 110px;"><span>KCPL Code</span></th>
                        <th><span>Model Name</span></th>
                        <th style="width: 200px;"><span>Adaptable Part</span></th>
                        ${!isCondenser ? '<th><span>Size</span></th>' : ''}
                        <th class="page-col" style="border-right:none;"><span>P.No</span></th>
                      </tr>
                    `;
                  }
                  const p = row;
                  return `
                    <tr>
                      <td ><span>${p.kcplCode || ''}</span></td>
                      <td><span>${p.modelName || ''}</span></td>
                      <td class="adaptable-col"><span>${p.adaptablePartNo || ''}</span></td>
                      ${!isCondenser ? `<td><span>${p.size || ''}</span></td>` : ''}
                      <td class="page-col"><span>${categoryPageMap.get(p.categoryId) ?? categoryPageMap.get(p.productType) ?? categoryPageMap.get(String(p.categoryId)) ?? ''}</span></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>

            <div class="footer">
              <span class="footer-left">KCPL Catalog</span>
              <span class="footer-center">${detailStartPage + idx}</span>
              <span class="footer-right">WWW.KCPLAUTO.COM</span>
            </div>
          </div>
        `;
      }).join('') : ''}
      ${finalCategoryMappings.map((cat: any) => cat.productChunks.map((chunk: any[], chunkIdx: number) => {
        const firstProd = chunk[0] || {};
        const appCat = firstProd.applicationCategory || "General";
        const brand = firstProd.brandName || "Other";
        const type = cat.name || "";
        const seriesName = `${appCat}   `.toUpperCase();

        return `
          <div class="sheet page-break">
            <div class="cat-section">
              <h2 class="section-title">${type}</h2>
              <h1 class="series-title"><span>${seriesName}</span></h1>
              <div class="brand-banner-container">
                <div class="brand-banner"><span>ADAPTABLE FOR ${brand}</span></div>
              </div>
              
              <div class="product-grid">
                ${chunk.map(p => `
                  <div class="product-card">
                    <div class="kcpl-code-label"><span>${p.kcplCode || ''}</span></div>
                    <div class="product-img-box">
                      ${p.imageUrl 
                        ? `<img src="${resolveUrl(p.imageUrl)}" class="product-img" />`
                        : `<div style="color:#cbd5e1; font-weight:bold;">NO IMAGE</div>`
                      }
                    </div>
                    <div class="product-detail-footer">                      ${p.modelName ? `<div><span class="detail-label">MODEL NAME:</span> <span>${p.modelName}</span></div>` : ''}
                      ${p.adaptablePartNo ? `<div><span class="detail-label">ADAPTABLE PART NO:</span> <span>${p.adaptablePartNo}</span></div>` : ''}
                      ${p.size ? `<div><span class="detail-label">SIZE:</span> <span>${p.size}</span></div>` : ''}
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="footer">
              <span class="footer-left">KCPL Catalog</span>
              <span class="footer-center">${cat.startPage + chunkIdx}</span>
              <span class="footer-right">WWW.KCPLAUTO.COM</span>
            </div>
          </div>
        `;
      }).join('')).join('')}

      <div class="sheet">
        ${footerPageContent}
        <div class="footer">
          <span>KCPL Catalog</span>
          <span class="page-number-box">${footerPageNo}</span>
          <span style="text-align: right;">WWW.KCPLAUTO.COM</span>
        </div>
      </div>
    `;

    if (bodyOnly) {
      return `
        <style>${styles}</style>
        <div class="catalog-content-root catalog-preview-root" style="background: transparent; padding: 20px 0;">
          <style>
            .catalog-preview-root .sheet { margin-bottom: 50px; box-shadow: 0 15px 50px rgba(0,0,0,0.12); border-radius: 4px; border: 1px solid #e2e8f0; }
          </style>
          ${mainBody}
        </div>
      `;
    }

    const html = `<!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>${styles}</style>
    </head>
    <body style="margin: 0; padding: 0;">
      ${mainBody}
      ${includeScript ? '<script>window.onload = () => { setTimeout(() => { window.print(); window.close(); }, 1000); }</script>' : ''}
    </body>
    </html>`;

    return html;
  };

  const handleExport = async () => {
    if (!previewData) return;
    
    setIsGenerating(true);
    try {
      toast({ 
        title: "Generating Perfect PDF...", 
        description: "Our backend rendering engine is processing the vector layout. This may take up to 20 seconds...",
      });

      const html = buildPrintHTML(previewData, { includeScript: false });

      const res = await fetch("/api/catalog/generate-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html }),
      });

      if (!res.ok) {
        throw new Error(await res.text() || "PDF generation request failed");
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const timestamp = new Date().toISOString().split('T')[0];
      link.setAttribute("download", `KCPL_Catalog_${timestamp}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      setStep(3);
      setIsDone(true);
      toast({ 
        title: "Download complete!", 
        description: "Your ultra-high-quality vector layout PDF has been successfully downloaded." 
      });
      
      // Log the export activity quietly in the background
      exportCatalog({
        format: "pdf",
        sections: previewData.sections ?? [],
      }).catch(err => console.warn("Export log failed", err));

    } catch (err: any) {
      console.error("PDF Generate Error:", err);
      toast({ title: "Export Failed", description: err.message || "Could not generate PDF from backend.", variant: "destructive" });
    } finally {
      setIsGenerating(false);
    }
  };

  const stepItems = [
    { id: 1, label: "Selection", helper: "Choose content and categories" },
    { id: 2, label: "Preview", helper: "Review compiled catalog" },
    { id: 3, label: "Generate", helper: "Print or download PDF" },
  ];
  if (showLivePreview && previewData) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-50 flex flex-col">
        <div className="bg-white/90 backdrop-blur-xl border-b border-border px-50 py-10 flex items-center justify-evenly shadow-sm sticky h-20 top-0 ">
          <div className="flex items-center gap-5">
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={() => setShowLivePreview(false)} 
              className="rounded-full hover:bg-slate-100 h-11 w-11 transition-all"
            >
              <ArrowLeft className="w-5 h-5 text-slate-600" />
            </Button>
            <div>
              <h2 className="text-2xl font-display font-bold text-slate-900 tracking-tight leading-none">Catalog Preview</h2>
              <p className="text-sm text-muted-foreground mt-1.5 font-medium">Review exactly how your catalog will look when printed</p>
            </div>
          </div>
          <div className="flex gap-4 items-center">
            <Button 
              variant="outline" 
              onClick={() => setShowLivePreview(false)} 
              className="h-12 w-40 px-8 font-semibold border-slate-200 hover:bg-slate-100 transition-all rounded-xl active:scale-95 flex items-center gap-2"
            >
              <ArrowLeft className="w-10 h-10" /> Edit Selection
            </Button>
            <Button 
              onClick={handleExport} 
              disabled={isGenerating}
              className="h-12 px-10 font-bold shadow-lg shadow-primary/25 hover:scale-[1.02] active:scale-95 transition-all rounded-xl gap-3 bg-primary text-primary-foreground min-w-[220px]"
            >
              {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />} 
              {isGenerating ? "Processing Catalog..." : "Export Catalog"}
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-12 flex flex-col items-center bg-slate-300 relative pattern-dots">
          <div 
            className="catalog-preview-root" 
            style={{ 
              width: '210mm', 
              background: 'transparent', 
              display: 'flex', 
              flexDirection: 'column', 
              gap: '40px',
              paddingBottom: '80px'
            }} 
            dangerouslySetInnerHTML={{ __html: buildPrintHTML(previewData, { forBrowser: true, bodyOnly: true }) }} 
          />
        </div>
      </div>
    );
  }

  return (
    <Layout>
      <div className="mx-auto mb-8 max-w-6xl">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm shadow-slate-900/5 md:p-7">
          <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900 md:text-4xl">
            <Download className="h-8 w-8 text-primary" />
            Export Engine
          </h1>
          <p className="mt-2 text-sm text-slate-500 md:text-base">
            Compile and generate full product catalogs for print or digital distribution.
          </p>

          <div className="mt-6 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 md:p-4">
            <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
              {stepItems.map((item) => {
                const isCompleted = step > item.id;
                const isActive = step === item.id;
                return (
                  <li
                    key={item.id}
                    className={`rounded-xl border px-3 py-3 transition-all duration-200 ease-out md:px-4 ${
                      isCompleted
                        ? "border-primary/30 bg-primary/5"
                        : isActive
                          ? "border-primary/40 bg-white shadow-sm shadow-primary/10"
                          : "border-slate-200 bg-white/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors ${
                          isCompleted
                            ? "border-primary bg-primary text-primary-foreground"
                            : isActive
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-slate-300 bg-slate-100 text-slate-500"
                        }`}
                      >
                        {isCompleted ? <CheckCircle2 className="h-4 w-4" /> : item.id}
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium ${
                            isActive || isCompleted ? "text-slate-900" : "text-slate-600"
                          }`}
                        >
                          {item.label}
                        </p>
                        <p className="text-xs text-slate-500">{item.helper}</p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl">
        {step === 1 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-5 shadow-sm shadow-slate-900/5">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                  <Settings2 className="h-5 w-5 text-primary" />
                  Configuration
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Configure content pages and product categories before generating preview.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <SectionCard
                title="Content Pages"
                description="Choose default page sets and fine-tune individual pages."
                icon={<Settings2 className="h-4 w-4" />}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Default Pages</p>
                    <p className="text-xs text-slate-500">
                      {selectedContentPageIds.length} of {visibleContentPages.length} selected
                    </p>
                  </div>
                  <div className="space-y-2">
                    {contentPresetOptions.map((option) => (
                      <SelectionCard
                        key={option.key}
                        checked={activeContentPreset === option.key}
                        onCheckedChange={() => applyContentPreset(option.key, option.pageIds)}
                        title={option.label}
                      />
                    ))}
                  </div>
                </div>

                <div className="h-px w-full bg-slate-200/80" />

                <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/40">
                  <button
                    type="button"
                    onClick={() => setIsContentChecklistOpen((prev) => !prev)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors duration-200 hover:bg-slate-100/70"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">Content Page Checklist</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {selectedContentPageIds.length} selected of {visibleContentPages.length}
                      </p>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 transition-transform duration-200 ${
                        isContentChecklistOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  <motion.div
                    initial={false}
                    animate={{
                      height: isContentChecklistOpen ? "auto" : 0,
                      opacity: isContentChecklistOpen ? 1 : 0,
                    }}
                    transition={{ duration: 0.22, ease: "easeInOut" }}
                    className="overflow-hidden"
                  >
                    <div className="border-t border-slate-200/80 bg-white p-3">
                      <div className="max-h-80 space-y-2 overflow-y-auto pr-1.5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/80 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
                        {visibleContentPages.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-xs text-slate-500">
                            No content pages available for this category context.
                          </p>
                        ) : (
                          visibleContentPages.map((page) => (
                            <SelectionCard
                              key={page.id}
                              checked={selectedContentPageIds.includes(page.id)}
                              onCheckedChange={() => toggleContentPage(page.id)}
                              title={page.title}
                              description={`Category: ${(page.category || "all").toUpperCase()} | Order: ${page.sortOrder}`}
                            />
                          ))
                        )}
                      </div>
                    </div>
                  </motion.div>
                </div>

                <div className="h-px w-full bg-slate-200/80" />

                <SelectionCard
                  checked={includeIndexPages}
                  onCheckedChange={() => setIncludeIndexPages((prev) => !prev)}
                  title="Include Index Pages"
                  description="Include formatted index and detail listing pages."
                />
              </SectionCard>

              <SectionCard
                title="Categories"
                description="Select one or more product categories to include in this catalog."
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {isFromAllProducts ? "All categories available" : "Source category preselected"}
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {masterProductTypes?.map((type) => (
                    <SelectionCard
                      key={type.id}
                      checked={selectedTypeNames.includes(type.name)}
                      onCheckedChange={() => toggleType(type.name)}
                      title={type.name}
                    />
                  ))}
                </div>
              </SectionCard>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button
                size="lg"
                className="h-11 rounded-xl px-6 font-medium shadow-md shadow-primary/20 transition-all duration-200 hover:shadow-lg"
                onClick={goToPreview}
                disabled={previewMutation.isPending}
              >
                {previewMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Generate Preview <ChevronRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {step === 2 && previewData && (
          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="space-y-6">
            <Card className="border-border/50 shadow-md">
              <CardContent className="p-8">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-8">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-center">
                    <div className="text-2xl font-bold text-primary">{previewData.categories?.reduce((t, c) => t + c.products.length, 0)}</div>
                    <div className="text-xs text-muted-foreground uppercase font-semibold">Total Products</div>
                  </div>
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-center">
                    <div className="text-2xl font-bold text-primary">{previewData.categories?.length}</div>
                    <div className="text-xs text-muted-foreground uppercase font-semibold">Categories</div>
                  </div>
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-center">
                    <div className="text-2xl font-bold text-primary">{previewData.contentPages?.length}</div>
                    <div className="text-xs text-muted-foreground uppercase font-semibold">Content Pages</div>
                  </div>
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-center">
                    <div className="text-2xl font-bold text-primary">{totalSheets}</div>
                    <div className="text-xs text-muted-foreground uppercase font-semibold">Total Sheets</div>
                  </div>
                </div>

                <div className="bg-primary/5 rounded-2xl p-8 text-center border border-primary/10">
                  <Eye className="w-12 h-12 text-primary mx-auto mb-4" />
                  <h3 className="text-xl font-bold mb-2">Live Catalog Preview Ready</h3>
                  <p className="text-muted-foreground max-w-md mx-auto mb-6 text-sm">
                    We have compiled the catalog based on your selection. Preview the actual layout before printing.
                  </p>
                  <Button size="lg" variant="outline" className="bg-white hover:bg-slate-50" onClick={() => setShowLivePreview(true)}>
                    <Eye className="w-4 h-4 mr-2" /> View Full Preview
                  </Button>
                </div>
              </CardContent>
            </Card>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(1)}><ChevronLeft className="w-4 h-4 mr-2" /> Back</Button>
              <Button size="lg" onClick={handleExport} disabled={isGenerating} className="min-w-[200px] shadow-lg shadow-primary/20">
                {isGenerating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />} 
                {isGenerating ? "Preparing..." : "Export Catalog"}
              </Button>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center py-12 text-center">
            <div className="w-20 h-20 bg-green-500/10 text-green-600 rounded-full flex items-center justify-center mb-6">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h2 className="text-3xl font-bold mb-2">Catalog Exported Successfully</h2>
            <p className="text-muted-foreground max-w-md mb-8">
              The catalog generation was completed. If you chose 'Print this PDF', make sure you save it via your browser's print dialog window.
            </p>
            <div className="flex gap-4">
              <Button variant="outline" className="h-11 px-6 rounded-xl" onClick={() => setStep(1)}>Create Another</Button>
              <Button className="h-11 px-6 rounded-xl" onClick={() => { setStep(2); setShowLivePreview(true); }}>Review Again</Button>
            </div>
          </motion.div>
        )}
      </div>
    </Layout>
  );
}

