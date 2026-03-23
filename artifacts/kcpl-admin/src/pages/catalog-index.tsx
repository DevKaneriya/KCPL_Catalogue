import { Layout } from "@/components/layout";
import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useGetCatalogIndex } from "@workspace/api-client-react";
import { Settings2, Car, Maximize, Search, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export default function CatalogIndex() {
  const { data: tree, isLoading } = useGetCatalogIndex();
  const aggregatedTree = useMemo<any[]>(() => {
    if (!tree) return [];
    // Group everything by trimmed name to ensure no duplicates from stray spaces
    const brandMap = new Map<string, { brand: string; sizes: any[] }>();
    
    tree.forEach((node, idx) => {
      // If brand is null/blank, treat it as a unique unbranded entry unless we want to merge all unbranded
      const brandName = (node.brand && node.brand.trim()) ? node.brand.trim() : 'Unbranded';
      const key = brandName.toLowerCase();
      
      const existing = brandMap.get(key);
      if (existing) {
        // Merge sizes into existing brand node
        node.sizes.forEach((newSize: any) => {
          const sizeKey = (newSize.size || '').trim().toLowerCase();
          const existingSize = existing.sizes.find(s => (s.size || '').trim().toLowerCase() === sizeKey);
          if (existingSize) {
            existingSize.products = [...existingSize.products, ...newSize.products];
          } else {
            existing.sizes.push(newSize);
          }
        });
      } else {
        brandMap.set(key, { ...node, brand: brandName });
      }
    });
    
    return Array.from(brandMap.values()).sort((a,b) => a.brand.localeCompare(b.brand));
  }, [tree]);

  return (
    <Layout>
      <div className="mb-8">
        <h1 className="text-3xl md:text-4xl font-display font-bold text-foreground flex items-center gap-3">
          <Settings2 className="w-8 h-8 text-primary" />
          Catalog Index
        </h1>
        <p className="text-muted-foreground mt-1">Auto-generated hierarchical view of products by Brand and Size.</p>
      </div>

      <Card className="border-border/50">
        <CardHeader className="bg-muted/30 border-b border-border/50">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Search className="w-5 h-5 text-muted-foreground" />
            Index Tree Explorer
          </CardTitle>
          <CardDescription>Browse SKUs organized by Vehicle Brand &rarr; Dimensions</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-12 text-center text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4" />
              Generating index...
            </div>
          ) : aggregatedTree?.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              No index data available. Add products with Brands and Sizes to populate.
            </div>
          ) : (
            <Accordion type="multiple" className="w-full">
              {aggregatedTree?.map((brandNode, idx) => (
                <AccordionItem value={`brand-${idx}`} key={idx} className="border-b border-border/50 px-4">
                  <AccordionTrigger className="hover:no-underline py-4">
                    <div className="flex items-center gap-3 w-full">
                      <div className="p-2 bg-primary/10 text-primary rounded-md">
                        <Car className="w-5 h-5" />
                      </div>
                      <span className="font-display font-bold text-xl uppercase tracking-wider">
                        {brandNode.brand || 'Unbranded'}
                      </span>
                      <Badge variant="secondary" className="ml-auto font-mono">
                        {brandNode.sizes.length} Sizes
                      </Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="pb-6">
                    <div className="pl-12 pr-4 space-y-4">
                       {brandNode.sizes.map((sizeNode: any, sIdx: number) => (
                        <Card key={`${brandNode.brand}-${sizeNode.size}-${sIdx}`} className="bg-muted/10 border-border shadow-none">
                          <div className="p-3 border-b border-border/50 bg-background/50 flex items-center gap-2">
                            <Maximize className="w-4 h-4 text-primary/70" />
                            <span className="font-semibold">{sizeNode.size || 'No Size Specified'}</span>
                            <span className="ml-auto text-xs text-muted-foreground font-mono">{sizeNode.products.length} SKUs</span>
                          </div>
                          <div className="p-0">
                            <ul className="divide-y divide-border/30">
                               {sizeNode.products.map((prod: any) => (
                                <li key={prod.id} className="p-3 flex justify-between items-center hover:bg-muted/30 transition-colors">
                                  <div className="flex items-center gap-3">
                                    {prod.imageUrl ? (
                                      <img src={prod.imageUrl} alt="" className="w-8 h-8 rounded bg-background object-cover border border-border" />
                                    ) : (
                                      <div className="w-8 h-8 rounded bg-background border border-border border-dashed" />
                                    )}
                                    <div>
                                      <p className="font-medium text-sm leading-none">{prod.modelName || 'Unnamed'}</p>
                                      <p className="text-xs text-muted-foreground mt-1 font-mono">{prod.kcplCode}</p>
                                    </div>
                                  </div>
                                   <Badge variant="outline" className="text-xs capitalize">{prod.productType || 'Unknown'}</Badge>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </Card>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </CardContent>
        <div className="p-4 border-t border-border/30 bg-muted/10 text-xs text-muted-foreground flex justify-between items-center">
           <span>Total: {aggregatedTree.length} Brands found with products</span>
           {tree && tree.length !== aggregatedTree.length && (
             <span>(Deduplicated from {tree.length} source entries)</span>
           )}
        </div>
      </Card>
    </Layout>
  );
}
