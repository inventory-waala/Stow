import {
  CatalogSnapshot,
  ExistingProduct,
  planImport,
  SchemaChecks,
  SnapshotType,
} from './import-planner';
import { ImportPlanDto } from './dto/import-plan.dto';

const apparel: SnapshotType = {
  id: 'vt_apparel',
  key: 'sized-apparel',
  name: 'Sized apparel',
  axis_key: 'size',
  attribute_schema: {
    type: 'object',
    properties: {
      size: { type: 'string', enum: ['S', 'M', 'L'] },
      colour: { type: 'string' },
    },
  },
  updated_at: new Date('2026-01-01T00:00:00Z'),
};

const single: SnapshotType = {
  id: 'vt_single',
  key: 'single',
  name: 'Single unit',
  axis_key: null,
  attribute_schema: { type: 'object', properties: {} },
  updated_at: new Date('2026-01-01T00:00:00Z'),
};

const checks: SchemaChecks = {
  axisOf: (t) =>
    t.axis_key === 'size'
      ? { key: 'size', label: 'Size', values: ['S', 'M', 'L'], free: false }
      : null,
  attributeProblems: (_t, attrs) =>
    typeof attrs.colour === 'number' ? ['/colour must be string'] : [],
};

const brief: ExistingProduct = {
  id: 'p_1001',
  code: '1001',
  name: 'BOYLEG BRIEF',
  tags: ['briefs'],
  attributes: { hsn_code: '6107', fabric: 'cotton' },
  metadata: {},
  barcodes: [{ value: '8901234567894', is_primary: true }],
  variants: [
    {
      id: 'v_navy',
      name: 'NAVY',
      variant_type_id: 'vt_apparel',
      attributes: { colour: 'NAVY' },
      metadata: {},
      sizes: [
        {
          id: 's_navy_m',
          label: 'M',
          sku: 'BB-NAVY-M',
          unit: 'pcs',
          attributes: {},
        },
      ],
    },
  ],
};

function snapshot(over: Partial<CatalogSnapshot> = {}): CatalogSnapshot {
  return {
    typesByKey: new Map([
      ['sized-apparel', apparel],
      ['single', single],
    ]),
    typesById: new Map([
      ['vt_apparel', apparel],
      ['vt_single', single],
    ]),
    categorySlugs: new Set(['innerwear']),
    locations: new Map([['MAIN', 'loc_main']]),
    productsByCode: new Map([['1001', brief]]),
    productsByImportIndex: new Map(),
    uncodedNames: new Set(),
    skuOwner: new Map([
      ['BB-NAVY-M', 's_navy_m'],
      ['TAKEN', 's_other'],
    ]),
    // A barcode is owned by the product it is printed on, not by a size.
    barcodeOwner: new Map([['8901234567894', 'p_1001']]),
    ...over,
  };
}

const plan = (body: Partial<ImportPlanDto>): ImportPlanDto =>
  ({ products: [], ...body }) as ImportPlanDto;

describe('planImport', () => {
  it('creates a new product with IN stock and a primary barcode', () => {
    const { preview, writes } = planImport(
      plan({
        products: [
          {
            name: 'Vest',
            code: '2002',
            category_slug: 'innerwear',
            barcodes: [{ value: '111' }],
            variants: [
              {
                name: 'WHITE',
                variant_type_key: 'sized-apparel',
                attributes: { colour: 'WHITE' },
                sizes: [
                  {
                    label: 'S',
                    sku: 'V-W-S',
                    opening_stock: [{ location_code: 'MAIN', quantity: '6' }],
                  },
                  {
                    label: 'M',
                    opening_stock: [
                      { location_code: 'MAIN', quantity: '0', reorder_at: '2' },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
      snapshot(),
      checks,
      'imp_1',
    );

    expect(preview.ok).toBe(true);
    expect(preview.products[0].action).toBe('create');
    expect(preview.summary.sizes.create).toBe(2);
    const w = writes.get(0)!;
    expect(w.barcodes).toEqual([
      { value: '111', type: undefined, is_primary: true, metadata: undefined },
    ]);
    expect(w.variants[0].sizes[0].stock[0]).toMatchObject({
      action: 'in',
      quantity: '6',
      location_id: 'loc_main',
    });
    expect(w.metadata).toEqual({ import: { id: 'imp_1', index: 0 } });
  });

  it('updates a product matched by code: merges attributes, sets stock on existing sizes, adds new sizes', () => {
    const { preview, writes } = planImport(
      plan({
        products: [
          {
            name: 'BOYLEG BRIEF',
            code: '1001',
            tags: ['kids'],
            attributes: { fabric: 'modal' },
            barcodes: [{ value: '8901234567894' }],
            variants: [
              {
                name: 'NAVY',
                sizes: [
                  {
                    label: 'M',
                    sku: 'BB-NAVY-M',
                    opening_stock: [{ location_code: 'MAIN', quantity: '12' }],
                  },
                  {
                    label: 'L',
                    opening_stock: [{ location_code: 'MAIN', quantity: '4' }],
                  },
                ],
              },
            ],
          },
        ],
      }),
      snapshot(),
      checks,
      'imp_2',
    );

    expect(preview.ok).toBe(true);
    const w = writes.get(0)!;
    expect(w.action).toBe('update');
    expect(w.product_id).toBe('p_1001');
    expect(w.attributes).toEqual({ hsn_code: '6107', fabric: 'modal' });
    expect(w.tags).toEqual(['briefs', 'kids']);
    const [m, l] = w.variants[0].sizes;
    expect(m).toMatchObject({
      action: 'update',
      size_id: 's_navy_m',
      sku: undefined,
    });
    // The code is already on this article, so there is nothing to add.
    expect(w.barcodes).toEqual([]);
    expect(m.stock[0].action).toBe('set');
    expect(l).toMatchObject({ action: 'create', label: 'L' });
    expect(l.stock[0].action).toBe('in');
  });

  it('rejects a SKU that belongs to another size or a barcode that belongs to another product, but still plans the other products', () => {
    const { preview, writes } = planImport(
      plan({
        products: [
          {
            name: 'A',
            code: 'A1',
            variants: [{ name: 'Default', sizes: [{ sku: 'TAKEN' }] }],
          },
          {
            name: 'B',
            code: 'B1',
            barcodes: [{ value: '8901234567894' }],
            variants: [{ name: 'Default' }],
          },
          { name: 'C', code: 'C1', variants: [{ name: 'Default' }] },
        ],
      }),
      snapshot(),
      checks,
      'imp_3',
    );

    expect(preview.ok).toBe(false);
    expect(preview.products[0].errors[0].message).toMatch(
      /SKU "TAKEN" already belongs/,
    );
    expect(preview.products[1].errors[0].message).toMatch(
      /Barcode .* already belongs/,
    );
    expect(preview.summary.products).toEqual({
      create: 1,
      update: 0,
      invalid: 2,
    });
    expect([...writes.keys()]).toEqual([2]);
  });

  it('enforces the variant type: axis values, single units, attribute schema and type changes', () => {
    const { preview } = planImport(
      plan({
        products: [
          {
            name: 'Bad size',
            variants: [
              {
                name: 'X',
                variant_type_key: 'sized-apparel',
                sizes: [{ label: 'XXL' }],
              },
            ],
          },
          {
            name: 'Single',
            variants: [
              {
                name: 'X',
                variant_type_key: 'single',
                sizes: [{ label: 'S' }, { label: 'M' }],
              },
            ],
          },
          {
            name: 'Attrs',
            variants: [
              {
                name: 'X',
                variant_type_key: 'sized-apparel',
                attributes: { colour: 3 },
                sizes: [{ label: 'S' }],
              },
            ],
          },
          {
            name: 'BOYLEG BRIEF',
            code: '1001',
            variants: [{ name: 'NAVY', variant_type_key: 'single' }],
          },
        ],
      }),
      snapshot(),
      checks,
      'imp_4',
    );

    expect(preview.products[0].errors[0].message).toMatch(
      /"XXL" is not allowed/,
    );
    expect(preview.products[1].errors[0].message).toMatch(
      /single unit, but 2 sizes/,
    );
    expect(preview.products[2].errors[0].message).toMatch(
      /colour must be string/,
    );
    expect(preview.products[3].errors[0].message).toMatch(
      /Change its type on the product page/,
    );
  });

  it('rejects prices on the product tree and duplicates inside the file', () => {
    const { preview } = planImport(
      plan({
        products: [
          {
            name: 'P',
            code: 'X',
            attributes: { mrp: '199' },
            variants: [{ name: 'Default' }],
          },
          {
            name: 'Q',
            code: 'X',
            variants: [{ name: 'Default' }, { name: 'Default' }],
          },
        ],
      }),
      snapshot(),
      checks,
      'imp_5',
    );

    expect(preview.products[0].errors[0].message).toMatch(/"mrp" is a price/);
    const messages = preview.products[1].errors.map((e) => e.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Product code "X" is also used/),
        expect.stringMatching(/listed twice/),
      ]),
    );
  });

  it('orders new categories parents first and finds codeless products this import already made', () => {
    const again: ExistingProduct = {
      ...brief,
      id: 'p_again',
      code: null,
      name: 'Loose item',
      variants: [],
    };
    const { preview, categoriesToCreate, writes } = planImport(
      plan({
        categories: [
          { slug: 'briefs', name: 'Briefs', parent_slug: 'kids' },
          { slug: 'kids', name: 'Kids', parent_slug: 'innerwear' },
        ],
        products: [
          {
            name: 'Loose item',
            category_slug: 'briefs',
            variants: [{ name: 'Default' }],
          },
        ],
      }),
      snapshot({ productsByImportIndex: new Map([[0, again]]) }),
      checks,
      'imp_6',
    );

    expect(categoriesToCreate.map((c) => c.slug)).toEqual(['kids', 'briefs']);
    expect(preview.summary.categories_to_create).toBe(2);
    expect(writes.get(0)).toMatchObject({
      action: 'update',
      product_id: 'p_again',
    });
  });

  it('reports unknown locations and categories', () => {
    const { preview } = planImport(
      plan({
        products: [
          {
            name: 'Z',
            category_slug: 'nope',
            variants: [
              {
                name: 'Default',
                sizes: [
                  {
                    opening_stock: [{ location_code: 'GODOWN', quantity: '1' }],
                  },
                ],
              },
            ],
          },
        ],
      }),
      snapshot(),
      checks,
      'imp_7',
    );
    const messages = preview.products[0].errors.map((e) => e.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Category "nope" does not exist/),
        expect.stringMatching(/Location "GODOWN" does not exist/),
      ]),
    );
  });
});
