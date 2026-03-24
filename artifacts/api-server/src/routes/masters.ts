import { Router, type IRouter } from "express";
import { db, productsTable, categoriesTable, brandsTable, applicationCategoriesTable, productTypesTable, brandToProductTypesTable, brandToAppCatsTable } from "@workspace/db";
import { eq, asc, and, inArray } from "drizzle-orm";
import { logActivity } from "../lib/activity-logger";
import { authenticate, requirePermission } from "../middleware/auth";

const router: IRouter = Router();

// Brands
router.get("/brands", authenticate, async (req, res): Promise<any> => {
  try {
    const productTypeId = req.query.productTypeId ? Number(req.query.productTypeId) : undefined;
    const applicationCategoryId = req.query.applicationCategoryId ? Number(req.query.applicationCategoryId) : undefined;
    
    let query = db.select({
      id: brandsTable.id,
      name: brandsTable.name,
      createdAt: brandsTable.createdAt,
      productTypeId: brandToProductTypesTable.productTypeId,
      applicationCategoryId: brandToAppCatsTable.applicationCategoryId
    }).from(brandsTable)
    .leftJoin(brandToProductTypesTable, eq(brandsTable.id, brandToProductTypesTable.brandId))
    .leftJoin(brandToAppCatsTable, eq(brandsTable.id, brandToAppCatsTable.brandId));

    let conditions = [];
    if (productTypeId) {
      conditions.push(eq(brandToProductTypesTable.productTypeId, productTypeId));
    }

    if (applicationCategoryId) {
      conditions.push(eq(brandToAppCatsTable.applicationCategoryId, applicationCategoryId));
    }

    if (conditions.length > 0) {
      query = query.where(and(...conditions)) as any;
    }

    const brands = await query.orderBy(asc(brandsTable.name));
    return res.json(brands);
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to fetch brands", message: err.message });
  }
});

router.post("/brands", authenticate, requirePermission("products:write"), async (req, res): Promise<any> => {
  try {
    const { name, productTypeId, applicationCategoryId } = req.body;
    if (!name || !productTypeId || !applicationCategoryId) {
      return res.status(400).json({ error: "Missing required fields" });
    }
    const trimmedName = name.trim();
    
    // 1. Ensure Brand entry exists (Single Source of Truth)
    await db.insert(brandsTable).values({ name: trimmedName }).onDuplicateKeyUpdate({ set: { name: trimmedName } });
    const [brand] = await db.select().from(brandsTable).where(eq(brandsTable.name, trimmedName));
    
    if (!brand) return res.status(500).json({ error: "Critial Error: Brand entity not found after ensure" });

    // 2. Map to Product Type
    await db.insert(brandToProductTypesTable).values({ 
      brandId: brand.id, 
      productTypeId: Number(productTypeId) 
    }).onDuplicateKeyUpdate({ set: { brandId: brand.id } });

    // 3. Map to Application Category
    await db.insert(brandToAppCatsTable).values({ 
      brandId: brand.id, 
      applicationCategoryId: Number(applicationCategoryId) 
    }).onDuplicateKeyUpdate({ set: { brandId: brand.id } });
    
    await logActivity({ 
      action: "Created/Mapped", 
      entityType: "Brand", 
      entityId: brand.id, 
      details: `Brand "${trimmedName}" ensured and mapped to Type ${productTypeId} / App ${applicationCategoryId}` 
    });
    
    // Return a flat object for UI compatibility
    return res.status(201).json({
      ...brand,
      productTypeId: Number(productTypeId),
      applicationCategoryId: Number(applicationCategoryId)
    });
  } catch (err: any) {
    console.error("FULL DB ERROR:", err);
    return res.status(500).json({ 
      error: "Failed to create brand", 
      message: err.message, 
      code: err.code
    });
  }
});

router.delete("/brands/:id", authenticate, requirePermission("products:write"), async (req, res): Promise<any> => {
  try {
    const id = Number(req.params.id);
    const [brand] = await db.select().from(brandsTable).where(eq(brandsTable.id, id));
    if (!brand) return res.status(404).json({ error: "Brand not found" });
    
    await db.delete(brandsTable).where(eq(brandsTable.id, id));
    
    await logActivity({ 
      action: "Deleted", 
      entityType: "Brand", 
      entityId: id, 
      details: `Brand "${brand.name}" deleted` 
    });
    
    return res.status(204).send();
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to delete brand", message: err.message });
  }
});

// Application Categories
router.get("/application-categories", authenticate, async (req, res): Promise<any> => {
  try {
    const productTypeId = req.query.productTypeId ? Number(req.query.productTypeId) : undefined;
    const where = productTypeId ? eq(applicationCategoriesTable.productTypeId, productTypeId) : undefined;
    
    const cats = await db.select().from(applicationCategoriesTable).where(where).orderBy(asc(applicationCategoriesTable.name));
    return res.json(cats);
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to fetch application categories", message: err.message });
  }
});

router.post("/application-categories", authenticate, requirePermission("products:write"), async (req, res): Promise<any> => {
  try {
    const { name, productTypeId } = req.body;
    if (!name) return res.status(400).json({ error: "Name is required" });
    if (!productTypeId) return res.status(400).json({ error: "Product Type ID is required" });
    
    await db.insert(applicationCategoriesTable).values({ 
      name, 
      productTypeId: Number(productTypeId) 
    }).onDuplicateKeyUpdate({ set: { name } });
    
    const [cat] = await db.select().from(applicationCategoriesTable).where(and(
      eq(applicationCategoriesTable.name, name),
      eq(applicationCategoriesTable.productTypeId, Number(productTypeId))
    ));
    
    await logActivity({ 
      action: "Created", 
      entityType: "ApplicationCategory", 
      entityId: cat?.id, 
      details: `Application Category "${name}" created` 
    });
    
    return res.status(201).json(cat);
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to create application category", message: err.message });
  }
});

router.delete("/application-categories/:id", authenticate, requirePermission("products:write"), async (req, res): Promise<any> => {
  try {
    const id = Number(req.params.id);
    const [cat] = await db.select().from(applicationCategoriesTable).where(eq(applicationCategoriesTable.id, id));
    if (!cat) return res.status(404).json({ error: "Application Category not found" });
    
    await db.delete(applicationCategoriesTable).where(eq(applicationCategoriesTable.id, id));
    
    await logActivity({ 
      action: "Deleted", 
      entityType: "ApplicationCategory", 
      entityId: id, 
      details: `Application Category "${cat.name}" deleted` 
    });
    
    return res.status(204).send();
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to delete application category", message: err.message });
  }
});

// Product Types
router.get("/product-types", authenticate, async (_req, res): Promise<any> => {
  try {
    const types = await db.select().from(productTypesTable).orderBy(asc(productTypesTable.name));
    return res.json(types);
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to fetch product types", message: err.message });
  }
});

router.post("/product-types", authenticate, requirePermission("products:write"), async (req, res): Promise<any> => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: "Name is required" });
    
    await db.insert(productTypesTable).values({ name }).onDuplicateKeyUpdate({ set: { name } });
    const [type] = await db.select().from(productTypesTable).where(eq(productTypesTable.name, name));
    
    await logActivity({ 
      action: "Created", 
      entityType: "ProductType", 
      entityId: type?.id, 
      details: `Product Type "${name}" created` 
    });
    
    return res.status(201).json(type);
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to create product type", message: err.message });
  }
});

router.delete("/product-types/:id", authenticate, requirePermission("products:write"), async (req, res): Promise<any> => {
  try {
    const id = Number(req.params.id);
    const [type] = await db.select().from(productTypesTable).where(eq(productTypesTable.id, id));
    if (!type) return res.status(404).json({ error: "Product Type not found" });
    
    await db.delete(productTypesTable).where(eq(productTypesTable.id, id));
    
    await logActivity({ 
      action: "Deleted", 
      entityType: "ProductType", 
      entityId: id, 
      details: `Product Type "${type.name}" deleted` 
    });
    
    return res.status(204).send();
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to delete product type", message: err.message });
  }
});

export default router;
