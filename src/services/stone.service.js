const prisma = require("../config/prisma");
const { serialize } = require("../utils/serialize");
const { uploadToR2, deleteFileFromR2 } = require("../utils/uploadToR2");

const auditService = require("./audit.service");


// ================= GET ALLs =================
const getStones = async (
  { includeInactive = false } = {}
) => {
  return await prisma.stone_categories.findMany({
    where: includeInactive
      ? {}
      : {
          is_active: true,
        },
    orderBy: {
      display_order: "asc",
    },
  });
};
const getCategoryProducts = async (
  slug,
  { includeInactive = false } = {}
) => {

  // FIND CATEGORY

const category =
  await prisma.stone_categories.findFirst({
    where: {
      slug,

      ...(includeInactive
        ? {}
        : {
            is_active: true,
          }),
    },
  });

  if (!category) {
    throw new Error("Category not found");
  }

  // PRODUCTS

const products =
  await prisma.stone_products.findMany({

    where: {
      category_id: category.id,

      ...(includeInactive
        ? {}
        : {
            is_active: true,
            is_published: true,
          }),
    },

      orderBy: {
        created_at: "desc",
      },

      select: {

        id: true,

        product_id: true,

        name: true,

        slug: true,

        small_description: true,

        stone_group: true,

        pattern: true,

        origin_country: true,

        thicknesses_cm: true,

        finishes_available: true,

        is_active: true,

        is_published: true,

        created_at: true,

        media: {

          where: {
            media_type: "CLOSEUP_IMAGE",
          },

          take: 1,

          select: {
            media_url: true,
          },
        },
      },
    });

  // FORMAT FEATURE IMAGE

  const formattedProducts =
    products.map((product) => ({

      ...product,

      closeup_image:
        product.media?.[0]?.media_url || null,

    }));

  // SERIALIZE BIGINT

  const serializedProducts =
    JSON.parse(
      JSON.stringify(
        formattedProducts,
        (_, value) =>
          typeof value === "bigint"
            ? value.toString()
            : value
      )
    );

  return {
    category,
    products: serializedProducts,
  };
};


const getProductDetails = async (
  slug,
  { includeInactive = false } = {}
) => {
  const product = await prisma.stone_products.findFirst({
    where: {
      slug,

      ...(includeInactive
        ? {}
        : {
            is_active: true,
            is_published: true,

            stone_categories: {
              is: {
                is_active: true,
              },
            },
          }),
    },

    select: {
      // BASIC
      id: true,
      product_id: true,
      name: true,
      slug: true,
      small_description: true,
      long_description: true,
      category_id: true,
      sealer: true,

      // DETAILS
      finishes_available: true,
      pattern: true,
      thicknesses_cm: true,
      average_sizes_inches: true,
      stone_group: true,
      translucent: true,
      cut_to_size: true,
      origin_country: true,
      vein_color: true,
      pantone_colour: true,

      // APPLICATIONS
      color_enhancing: true,
      countertops_vanities: true,
      interior_floor: true,
      interior_wall: true,
      shower_wall: true,
      shower_floor: true,
      exterior_floor: true,
      exterior_wall: true,
      pool_fountain: true,
      // fireplace: true,
      furniture_top: true,

      // SILICA
      silica_warning: true,
      silica_warning_message: true,
      silica_datasheet_url: true,

      // SPECIFICATIONS
      abrasion_resistance: true,
      stain_resistance: true,
      etching_resistance: true,
      heat_resistance: true,
      uv_resistance: true,
      color_range: true,
      movement_index: true,

      // VARIATION
      variation_level: true,

      // FLAGS
      is_featured: true,
      is_new_arrival: true,
      is_trending: true,
      is_active: true,
      is_published: true,

      // DATES
      created_at: true,
      updated_at: true,

      // CATEGORY
      stone_categories: {
        select: {
          id: true,
          name: true,
          slug: true,
          silica_warning: true,
          silica_warning_message: true,
          silica_datasheet_url: true,
        },
      },

      // SEO
      stone_product_seo: {
        select: {
          id: true,
          meta_title: true,
          meta_description: true,
          canonical_url: true,
          og_title: true,
          og_description: true,
          og_image: true,
          schema_markup: true,
          robots_index: true,
          robots_follow: true,
          seo_content: true,
        },
      },

      // FAQ
      product_faqs: {
        where: includeInactive
          ? {}
          : {
              is_active: true,
            },

        orderBy: {
          sort_order: "asc",
        },

        select: {
          id: true,
          question: true,
          answer: true,
          sort_order: true,
          is_active: true,
        },
      },

      // MEDIA
      media: {
        orderBy: {
          display_order: "asc",
        },

        select: {
          id: true,
          alt_text: true,
          media_type: true,
          media_url: true,
          public_id: true,
          display_order: true,
        },
      },
    },
  });

  if (!product) {
    return null;
  }

  // ========================================================
  // MEDIA FORMATTING
  // ========================================================

  const getMediaUrls = (type) =>
    product.media
      .filter(
        (item) =>
          String(item.media_type).toUpperCase() === type
      )
      .map((item) => item.media_url);

  const closeup_images =
    getMediaUrls("CLOSEUP_IMAGE");

  const slab_images =
    getMediaUrls("SLAB_IMAGE");

  const featured_videos =
    getMediaUrls("FEATURED_VIDEO");

  const application_images =
    getMediaUrls("APPLICATION_IMAGE");

  const bookmatch_slipmatchs =
    getMediaUrls("BOOKMATCH_SLIPMATCH");

  // ========================================================
  // SEPARATE SEO AND FAQ
  // ========================================================

  const {
    stone_product_seo,
    product_faqs,
    ...productWithoutSeo
  } = product;

  // ========================================================
  // SERIALIZE IDS
  // ========================================================

  const toSafeId = (value) => {
    if (value === null || value === undefined) {
      return null;
    }

    return value.toString();
  };

  // ========================================================
  // FORMAT SEO
  // ========================================================

  const seo = stone_product_seo
    ? {
        id: toSafeId(stone_product_seo.id),

        meta_title:
          stone_product_seo.meta_title,

        meta_description:
          stone_product_seo.meta_description,

        canonical_url:
          stone_product_seo.canonical_url,

        og_title:
          stone_product_seo.og_title,

        og_description:
          stone_product_seo.og_description,

        og_image:
          stone_product_seo.og_image,

        schema_markup:
          stone_product_seo.schema_markup,

        robots_index:
          stone_product_seo.robots_index,

        robots_follow:
          stone_product_seo.robots_follow,

        seo_content:
          stone_product_seo.seo_content,
      }
    : null;

  // ========================================================
  // FORMAT FAQ
  // ========================================================

  const faqs = product_faqs.map((faq) => ({
    id: toSafeId(faq.id),
    question: faq.question,
    answer: faq.answer,
    sort_order: faq.sort_order,
    is_active: faq.is_active,
  }));

  // ========================================================
  // FINAL RESPONSE
  // ========================================================

  return serializeBigInt({
    ...productWithoutSeo,

    id: toSafeId(product.id),

    category_id: toSafeId(product.category_id),

    stone_categories: product.stone_categories
      ? {
          ...product.stone_categories,
          id: toSafeId(product.stone_categories.id),
        }
      : null,

    media: product.media.map((item) => ({
      ...item,
      id: toSafeId(item.id),
    })),

    seo,
    faqs,

    silica_warning:
      product.silica_warning ||
      product.stone_categories?.silica_warning ||
      false,

    silica_warning_message:
      product.silica_warning_message ||
      product.stone_categories?.silica_warning_message ||
      null,

    silica_datasheet_url:
      product.silica_datasheet_url ||
      product.stone_categories?.silica_datasheet_url ||
      null,

    closeup_images,
    slab_images,
    featured_videos,
    application_images,
    bookmatch_slipmatchs,
  });
};


// ========================================================
// CMS ADMIN CATEGORY LIST
// ========================================================

const getAdminStones = async () => {
  return getStones({
    includeInactive: true,
  });
};

// ========================================================
// CMS ADMIN CATEGORY PRODUCTS
// ========================================================

const getAdminCategoryProducts = async (slug) => {
  return getCategoryProducts(slug, {
    includeInactive: true,
  });
};

// ========================================================
// CMS ADMIN PRODUCT DETAILS
// ========================================================

const getAdminProductDetails = async (slug) => {
  return getProductDetails(slug, {
    includeInactive: true,
  });
};


const searchProducts = async ({
  searchTerm,
  categoryId = null,
  status = 'active',
  page = 1,
  limit = 24,
}) => {
  const normalizedSearchTerm =
    String(searchTerm || '').trim();

  const safePage = Math.max(
    Number(page) || 1,
    1
  );

  const safeLimit = Math.min(
    Math.max(
      Number(limit) || 24,
      1
    ),
    50
  );

  const skip =
    (safePage - 1) *
    safeLimit;

const where = {
  OR: [
    {
      name: {
        contains: normalizedSearchTerm,
        mode: 'insensitive',
      },
    },
    {
      slug: {
        contains: normalizedSearchTerm,
        mode: 'insensitive',
      },
    },
  ],
};

  if (
    categoryId !== null &&
    categoryId !== undefined &&
    categoryId !== ''
  ) {
    const parsedCategoryId =
      Number(categoryId);

    if (
      Number.isInteger(
        parsedCategoryId
      ) &&
      parsedCategoryId > 0
    ) {
      where.category_id =
        parsedCategoryId;
    }
  }

  if (status === 'active') {
    where.is_active = true;
  } else if (
    status === 'inactive'
  ) {
    where.is_active = false;
  }

  const [
    products,
    total,
  ] = await prisma.$transaction([
    prisma.stone_products.findMany({
      where,

      orderBy: {
        name: 'asc',
      },

      skip,
      take: safeLimit,

      select: {
        id: true,
        product_id: true,
        name: true,
        slug: true,
        small_description: true,
        stone_group: true,
        pattern: true,
        origin_country: true,
        vein_color: true,
        thicknesses_cm: true,
        finishes_available: true,
        category_id: true,
        is_active: true,
        is_published: true,
        is_featured: true,
        is_trending: true,
        is_new_arrival: true,
        created_at: true,
        updated_at: true,

        stone_categories: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },

        media: {
          where: {
            media_type:
              'CLOSEUP_IMAGE',
          },

          orderBy: {
            display_order: 'asc',
          },

          take: 1,

          select: {
            id: true,
            media_url: true,
            alt_text: true,
            display_order: true,
          },
        },
      },
    }),

    prisma.stone_products.count({
      where,
    }),
  ]);

  const formattedProducts =
    products.map((product) => ({
      ...product,

      closeup_image:
        product.media?.[0]
          ?.media_url || null,

      category:
        product.stone_categories
          ? {
            id:
              product
                .stone_categories.id,

            name:
              product
                .stone_categories.name,

            slug:
              product
                .stone_categories.slug,
          }
          : null,
    }));

  return serializeBigInt({
    products:
      formattedProducts,

    pagination: {
      page: safePage,
      limit: safeLimit,
      total,

      totalPages:
        Math.ceil(
          total / safeLimit
        ),

      hasNextPage:
        safePage * safeLimit <
        total,

      hasPreviousPage:
        safePage > 1,
    },
  });
};

// ================  CATEGORY CRUD ================

const createCategory = async (
  body,
  audit = {}
) => {
  const createData = {
    name: body.name?.trim(),

    slug: body.slug?.trim(),

    description:
      body.description?.trim() || null,

    parent_id:
      body.parent_id === '' ||
        body.parent_id === null ||
        body.parent_id === undefined
        ? null
        : Number(body.parent_id),

    thumbnail_url:
      body.thumbnail_url || null,

    banner_url:
      body.banner_url || null,

    display_order:
      body.display_order === '' ||
        body.display_order === null ||
        body.display_order === undefined
        ? 1
        : Number(body.display_order),

    silica_warning:
      body.silica_warning === 'true' ||
      body.silica_warning === true,

    silica_warning_message:
      body.silica_warning_message?.trim() ||
      null,

    silica_datasheet_url:
      body.silica_datasheet_url || null,

    is_active:
      body.is_active === undefined
        ? true
        : body.is_active === 'true' ||
        body.is_active === true,
  };

  return auditService.track({
    audit,

    action: 'CREATE',

    resourceType: 'CATEGORY',

    moduleName: 'Stone Management',

    operation: () =>
      prisma.stone_categories.create({
        data: createData,
      }),
  });
};

// ----------------------------------------------------------------------

const updateCategory = async (
  id,
  body,
  audit = {}
) => {
  const categoryId = Number(id);

  if (!Number.isInteger(categoryId)) {
    throw new Error('Invalid category ID');
  }

  const existingCategory =
    await prisma.stone_categories.findUnique({
      where: {
        id: categoryId,
      },
    });

  if (!existingCategory) {
    throw new Error('Category not found');
  }

  const updateData = {};

  if ('name' in body) {
    updateData.name =
      body.name?.trim();
  }

  if ('slug' in body) {
    updateData.slug =
      body.slug?.trim();
  }

  if ('description' in body) {
    updateData.description =
      body.description?.trim() || null;
  }

  if ('parent_id' in body) {
    updateData.parent_id =
      body.parent_id === '' ||
        body.parent_id === null ||
        body.parent_id === undefined
        ? null
        : Number(body.parent_id);
  }

  if ('thumbnail_url' in body) {
    updateData.thumbnail_url =
      body.thumbnail_url || null;
  }

  if ('banner_url' in body) {
    updateData.banner_url =
      body.banner_url || null;
  }

  if ('display_order' in body) {
    updateData.display_order =
      body.display_order === '' ||
        body.display_order === null ||
        body.display_order === undefined
        ? null
        : Number(body.display_order);
  }

  if ('is_active' in body) {
    updateData.is_active =
      body.is_active === 'true' ||
      body.is_active === true;
  }

  if ('silica_warning' in body) {
    updateData.silica_warning =
      body.silica_warning === 'true' ||
      body.silica_warning === true;
  }

  if (
    'silica_warning_message' in body
  ) {
    updateData.silica_warning_message =
      body.silica_warning_message?.trim() ||
      null;
  }

  if (
    'silica_datasheet_url' in body
  ) {
    updateData.silica_datasheet_url =
      body.silica_datasheet_url || null;
  }

  if ('meta_description' in body) {
    updateData.meta_description =
      body.meta_description?.trim() || null;
  }

  if ('meta_keywords' in body) {
    updateData.meta_keywords =
      body.meta_keywords?.trim() || null;
  }

  if ('seo_title' in body) {
    updateData.seo_title =
      body.seo_title?.trim() || null;
  }

  if (
    updateData.parent_id === categoryId
  ) {
    throw new Error(
      'A category cannot be its own parent'
    );
  }

  return auditService.track({
    audit,

    action: 'UPDATE',

    resourceType: 'CATEGORY',

    resourceId:
      existingCategory.id,

    moduleName:
      'Stone Management',

    oldValues:
      existingCategory,

    operation: async () => {
      const updatedCategory =
        await prisma.stone_categories.update({
          where: {
            id: categoryId,
          },

          data: updateData,
        });

      // When a parent category is deactivated,
      // deactivate its direct child categories.
      if (
        'is_active' in updateData &&
        updateData.is_active === false
      ) {
        await prisma.stone_categories.updateMany({
          where: {
            parent_id: categoryId,
          },

          data: {
            is_active: false,
          },
        });
      }

      return updatedCategory;
    },
  });
};
// ================  PRODUCT CRUD ================

const serializeBigInt = (data) => {
  return JSON.parse(
    JSON.stringify(
      data,
      (_, value) =>
        typeof value === "bigint"
          ? value.toString()
          : value
    )
  );
};



const createProduct = async (
  body,
  files,
  audit = {}
) => {
  /* ========================================================
     HELPERS
  ======================================================== */

  const toBool = (value) =>
    value === true ||
    value === "true";

  const parseArray = (value) => {
    try {
      if (!value) {
        return [];
      }

      if (Array.isArray(value)) {
        return value;
      }

      return JSON.parse(value);
    } catch {
      return [];
    }
  };

  const parseJson = (value) => {
    try {
      if (
        value === null ||
        value === undefined ||
        value === ""
      ) {
        return null;
      }

      if (typeof value === "object") {
        return value;
      }

      return JSON.parse(value);
    } catch {
      return null;
    }
  };

  const parseFaqs = (value) => {
    try {
      if (!value) {
        return [];
      }

      if (Array.isArray(value)) {
        return value;
      }

      return JSON.parse(value);
    } catch {
      return [];
    }
  };

  /* ========================================================
     UNIQUE PRODUCT SLUG
  ======================================================== */

  const requestedSlug = String(body.slug || body.name || "").trim();
  const baseSlug = makeSlug(requestedSlug)
    .slice(0, 255)
    .replace(/-+$/, "");

  if (!baseSlug) {
    throw new Error("A valid product slug is required");
  }

  const generateUniqueProductSlug = async () => {
    let candidate = baseSlug;
    let counter = 2;

    while (await prisma.stone_products.findUnique({
      where: { slug: candidate },
      select: { slug: true },
    })) {
      const suffix = `-${counter++}`;
      candidate = baseSlug
        .slice(0, 255 - suffix.length)
        .replace(/-+$/, "") + suffix;
    }

    return candidate;
  };

  let uniqueSlug = await generateUniqueProductSlug();

  const resolveCanonicalUrl = () => {
    const canonical = body.canonical_url || null;
    if (!canonical || uniqueSlug === requestedSlug) {
      return canonical;
    }

    try {
      const url = new URL(canonical);
      const parts = url.pathname.split("/").filter(Boolean);

      if (
        url.origin === "https://www.ultrastones.com" &&
        parts.length === 3 &&
        parts[0] === "product" &&
        parts[2] === requestedSlug
      ) {
        parts[2] = uniqueSlug;
        url.pathname = "/" + parts.join("/");
        return url.toString();
      }
    } catch {
      return canonical;
    }

    return canonical;
  };

  /* ========================================================
     FILE UPLOAD
  ======================================================== */

  const uploadFiles = async (
    fileArray,
    folder,
    resourceType = "image"
  ) => {
    if (
      !fileArray ||
      fileArray.length === 0
    ) {
      return [];
    }

    return Promise.all(
      fileArray.map(
        async (file) => {
          const uploaded =
            await uploadToR2(
              file.path,
              folder,
              resourceType
            );

          return {
            media_url:
              uploaded.secure_url,

            public_id:
              uploaded.public_id ||
              null,
          };
        }
      )
    );
  };

  /* ========================================================
     UPLOAD MEDIA
  ======================================================== */

  const featuredImages =
    await uploadFiles(
      files?.closeup_images,
      "ultrastones/products/featured"
    );

  const galleryImages =
    await uploadFiles(
      files?.slab_images,
      "ultrastones/products/gallery"
    );

  const featuredVideos =
    await uploadFiles(
      files?.featured_videos,
      "ultrastones/products/videos",
      "video"
    );

  const applicationImages =
    await uploadFiles(
      files?.application_images,
      "ultrastones/products/application"
    );

  const bookmatchSlipmatchImages =
    await uploadFiles(
      files?.bookmatch_slipmatch,
      "ultrastones/products/bookmatch-slipmatch"
    );

  /* ========================================================
     FAQ
  ======================================================== */

  const faqs =
    parseFaqs(
      body.faqs
    )
      .filter(
        (faq) =>
          faq?.question?.trim() &&
          faq?.answer?.trim()
      )
      .map(
        (faq, index) => ({
          question:
            faq.question.trim(),

          answer:
            faq.answer.trim(),

          sort_order:
            faq.sort_order ??
            index,

          is_active:
            faq.is_active ??
            true,
        })
      );

  /* ========================================================
     CREATE
  ======================================================== */

  const createdProduct =
    await auditService.track({
      audit,

      action:
        "CREATE",

      resourceType:
        "PRODUCT",

      moduleName:
        "Stone Management",

      operation: async () => {
        const MAX_SLUG_ATTEMPTS = 10;

        for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
          try {
            return await prisma.stone_products.create({
              data: {
                /* =============================================
                   BASIC
                ============================================= */

                name:
                  body.name,

                slug:
                  uniqueSlug,

                small_description:
                  body.small_description ||
                  null,

                long_description:
                  body.long_description ||
                  null,

                category_id:
                  body.category_id
                    ? Number(
                      body.category_id
                    )
                    : null,

                /* =============================================
                   SILICA
                ============================================= */

                silica_warning:
                  toBool(
                    body.silica_warning
                  ),

                silica_warning_message:
                  body.silica_warning_message ||
                  null,

                silica_datasheet_url:
                  body.silica_datasheet_url ||
                  null,

                /* =============================================
                   DETAILS
                ============================================= */

                finishes_available:
                  parseArray(
                    body.finishes_available
                  ),

                pattern:
                  body.pattern ||
                  null,

                thicknesses_cm:
                  parseArray(
                    body.thicknesses_cm
                  ),

                average_sizes_inches:
                  parseArray(
                    body.average_sizes_inches
                  ),

                stone_group:
                  body.stone_group ||
                  null,

                translucent:
                  toBool(
                    body.translucent
                  ),

                cut_to_size:
                  toBool(
                    body.cut_to_size
                  ),

                origin_country:
                  body.origin_country ||
                  null,

                vein_color:
                  typeof body.vein_color === "string"
                    ? body.vein_color.trim() || null
                    : null,

                pantone_colour:
                  body.pantone_colour ||
                  null,

                sealer:
                  body.sealer ||
                  null,

                /* =============================================
                   APPLICATIONS
                ============================================= */

                color_enhancing:
                  toBool(
                    body.color_enhancing
                  ),

                countertops_vanities:
                  toBool(
                    body.countertops_vanities
                  ),

                interior_floor:
                  toBool(
                    body.interior_floor
                  ),

                interior_wall:
                  toBool(
                    body.interior_wall
                  ),

                shower_wall:
                  toBool(
                    body.shower_wall
                  ),

                shower_floor:
                  toBool(
                    body.shower_floor
                  ),

                exterior_floor:
                  toBool(
                    body.exterior_floor
                  ),

                exterior_wall:
                  toBool(
                    body.exterior_wall
                  ),

                pool_fountain:
                  toBool(
                    body.pool_fountain
                  ),

                fireplace:
                  toBool(
                    body.fireplace
                  ),

                furniture_top:
                  toBool(
                    body.furniture_top
                  ),

                /* =============================================
                   SPECIFICATIONS
                ============================================= */

                abrasion_resistance:
                  body.abrasion_resistance ||
                  null,

                stain_resistance:
                  body.stain_resistance ||
                  null,

                etching_resistance:
                  body.etching_resistance ||
                  null,

                heat_resistance:
                  body.heat_resistance ||
                  null,

                uv_resistance:
                  body.uv_resistance ||
                  null,

                color_range:
                  body.color_range ||
                  null,

                movement_index:
                  body.movement_index ||
                  null,

                /* =============================================
                   VARIATION
                ============================================= */

                variation_level:
                  body.variation_level ||
                  null,

                /* =============================================
                   FLAGS
                ============================================= */

                is_featured:
                  toBool(
                    body.is_featured
                  ),

                is_trending:
                  toBool(
                    body.is_trending
                  ),

                is_new_arrival:
                  toBool(
                    body.is_new_arrival
                  ),

                is_active:
                  true,

                /* =============================================
                   SEO
                ============================================= */

                stone_product_seo: {
                  create: {
                    meta_title:
                      body.meta_title ||
                      null,

                    meta_description:
                      body.meta_description ||
                      null,

                    canonical_url:
                      resolveCanonicalUrl(),

                    og_title:
                      body.og_title ||
                      null,

                    og_description:
                      body.og_description ||
                      null,

                    og_image:
                      body.og_image ||
                      null,

                    schema_markup:
                      parseJson(
                        body.schema_markup
                      ),

                    robots_index:
                      body.robots_index !==
                        undefined
                        ? toBool(
                          body.robots_index
                        )
                        : true,

                    robots_follow:
                      body.robots_follow !==
                        undefined
                        ? toBool(
                          body.robots_follow
                        )
                        : true,

                    seo_content:
                      body.seo_content ||
                      null,
                  },
                },

                /* =============================================
                   FAQ
                ============================================= */

                product_faqs: {
                  create:
                    faqs,
                },

                /* =============================================
                   MEDIA
                ============================================= */

                media: {
                  create: [
                    ...featuredImages.map(
                      (
                        image,
                        index
                      ) => ({
                        media_type:
                          "CLOSEUP_IMAGE",

                        media_url:
                          image.media_url,

                        public_id:
                          image.public_id,

                        display_order:
                          index,
                      })
                    ),

                    ...galleryImages.map(
                      (
                        image,
                        index
                      ) => ({
                        media_type:
                          "SLAB_IMAGE",

                        media_url:
                          image.media_url,

                        public_id:
                          image.public_id,

                        display_order:
                          index,
                      })
                    ),

                    ...featuredVideos.map(
                      (
                        video,
                        index
                      ) => ({
                        media_type:
                          "FEATURED_VIDEO",

                        media_url:
                          video.media_url,

                        public_id:
                          video.public_id,

                        display_order:
                          index,
                      })
                    ),

                    ...applicationImages.map(
                      (
                        image,
                        index
                      ) => ({
                        media_type:
                          "APPLICATION_IMAGE",

                        media_url:
                          image.media_url,

                        public_id:
                          image.public_id,

                        display_order:
                          index,
                      })
                    ),

                    ...bookmatchSlipmatchImages.map(
                      (
                        image,
                        index
                      ) => ({
                        media_type:
                          "BOOKMATCH_SLIPMATCH",

                        media_url:
                          image.media_url,

                        public_id:
                          image.public_id,

                        display_order:
                          index,
                      })
                    ),
                  ],
                },
              },

              include: {
                stone_product_seo:
                  true,

                media:
                  true,

                product_faqs:
                  true,
              },
            });
          } catch (error) {
            const target = error?.meta?.target;
            const isSlugConflict =
              error?.code === "P2002" &&
              (Array.isArray(target)
                ? target.length === 1 && target[0] === "slug"
                : target === "slug" || target === "stone_products_slug_key");

            if (!isSlugConflict || attempt === MAX_SLUG_ATTEMPTS - 1) {
              throw error;
            }

            uniqueSlug = await generateUniqueProductSlug();
          }
        }
      },
    });

  return serializeBigInt(
    createdProduct
  );
};

/* =========================================================
   UPDATE PRODUCT
========================================================= */

const updateProduct = async (
  id,
  body,
  files,
  audit = {}
) => {
  console.time(
    `UPDATE_PRODUCT_TOTAL_${id}`
  );

  /* ========================================================
     HELPERS
  ======================================================== */

  const hasField = (
    field
  ) =>
    Object.prototype.hasOwnProperty.call(
      body,
      field
    );

  const toBool = (value) =>
    value === true ||
    value === "true";

  const parseArray = (value) => {
    try {
      if (
        value === null ||
        value === undefined ||
        value === ""
      ) {
        return [];
      }

      if (Array.isArray(value)) {
        return value;
      }

      return JSON.parse(value);
    } catch {
      return [];
    }
  };

  const parseJson = (value) => {
    try {
      if (
        value === null ||
        value === undefined ||
        value === ""
      ) {
        return null;
      }

      if (
        typeof value ===
        "object"
      ) {
        return value;
      }

      return JSON.parse(
        value
      );
    } catch {
      return null;
    }
  };

  const parseFaqs = (value) => {
    try {
      if (
        value === null ||
        value === undefined ||
        value === ""
      ) {
        return [];
      }

      if (Array.isArray(value)) {
        return value;
      }

      return JSON.parse(
        value
      );
    } catch {
      return [];
    }
  };

  const normalizeComparable = (
    value
  ) => {
    if (
      value === undefined ||
      value === ""
    ) {
      return null;
    }

    if (value === null) {
      return null;
    }

    if (Array.isArray(value)) {
      return value.map(
        normalizeComparable
      );
    }

    if (
      typeof value ===
      "object"
    ) {
      return Object.keys(
        value
      )
        .sort()
        .reduce(
          (acc, key) => {
            acc[key] =
              normalizeComparable(
                value[key]
              );

            return acc;
          },
          {}
        );
    }

    if (
      typeof value ===
      "bigint"
    ) {
      return value.toString();
    }

    return value;
  };

  const valuesEqual = (
    first,
    second
  ) =>
    JSON.stringify(
      normalizeComparable(
        first
      )
    ) ===
    JSON.stringify(
      normalizeComparable(
        second
      )
    );

  const uploadFiles = async (
    fileArray,
    folder,
    resourceType = "image"
  ) => {
    if (
      !fileArray ||
      fileArray.length === 0
    ) {
      return [];
    }

    return Promise.all(
      fileArray.map(
        async (file) => {
          const uploaded =
            await uploadToR2(
              file.path,
              folder,
              resourceType
            );

          return {
            media_url:
              uploaded.secure_url,

            public_id:
              uploaded.public_id ||
              null,

            alt_text:
              null,
          };
        }
      )
    );
  };

  /* ========================================================
     EXISTING PRODUCT
  ======================================================== */

  const existingProduct =
    await prisma.stone_products.findUnique({
      where: {
        id:
          BigInt(id),
      },

      include: {
        stone_product_seo:
          true,

        media: {
          orderBy: [
            {
              media_type:
                "asc",
            },
            {
              display_order:
                "asc",
            },
          ],
        },

        product_faqs: {
          orderBy: {
            sort_order:
              "asc",
          },
        },
      },
    });

  if (!existingProduct) {
    throw new Error(
      "Product not found"
    );
  }

  /* ========================================================
     EXISTING MEDIA FROM FRONTEND
  ======================================================== */

  const hasExistingMediaPayload =
    hasField(
      "existing_media"
    );

  /*
   * If existing_media wasn't submitted,
   * preserve the database media.
   *
   * If it WAS submitted, that becomes
   * the desired retained-media list.
   */
  const existingMedia =
    hasExistingMediaPayload
      ? parseArray(
        body.existing_media
      )
      : existingProduct.media.map(
        (item) => ({
          id:
            item.id.toString(),

          media_type:
            item.media_type,

          media_url:
            item.media_url,

          public_id:
            item.public_id,

          alt_text:
            item.alt_text,

          display_order:
            item.display_order,
        })
      );

  const uploadedFeaturedVideos =
    parseArray(
      body.uploaded_featured_videos
    );

  /* ========================================================
     RETAINED MEDIA HELPER
  ======================================================== */

  const getRetainedMediaByType = (
    type
  ) =>
    existingMedia
      .filter(
        (item) =>
          item.media_type ===
          type &&
          item.media_url
      )
      .map(
        (item) => ({
          media_url:
            item.media_url,

          public_id:
            item.public_id ||
            null,

          alt_text:
            item.alt_text ||
            null,

          display_order:
            item.display_order ??
            0,
        })
      );

  /* ========================================================
     SILICA DATASHEET
  ======================================================== */

  const silicaDatasheetUrl =
    hasField(
      "silica_datasheet_url"
    )
      ? String(
        body.silica_datasheet_url ||
        ""
      ).trim() || null
      : existingProduct.silica_datasheet_url;

  /* ========================================================
     SEO
  ======================================================== */

  const oldSeo =
    existingProduct
      .stone_product_seo ||
    {};

  const getSeoValue = (
    field,
    fallback = null
  ) => {
    if (
      !hasField(field)
    ) {
      return (
        oldSeo[field] ??
        fallback
      );
    }

    const value =
      body[field];

    return value === ""
      ? null
      : value;
  };

  const newSeo = {
    meta_title:
      getSeoValue(
        "meta_title"
      ),

    meta_description:
      getSeoValue(
        "meta_description"
      ),

    canonical_url:
      getSeoValue(
        "canonical_url"
      ),

    og_title:
      getSeoValue(
        "og_title"
      ),

    og_description:
      getSeoValue(
        "og_description"
      ),

    og_image:
      getSeoValue(
        "og_image"
      ),

    schema_markup:
      hasField(
        "schema_markup"
      )
        ? parseJson(
          body.schema_markup
        )
        : oldSeo.schema_markup ??
        null,

    robots_index:
      hasField(
        "robots_index"
      )
        ? toBool(
          body.robots_index
        )
        : oldSeo.robots_index ??
        true,

    robots_follow:
      hasField(
        "robots_follow"
      )
        ? toBool(
          body.robots_follow
        )
        : oldSeo.robots_follow ??
        true,

    seo_content:
      getSeoValue(
        "seo_content"
      ),
  };

  const oldSeoSnapshot = {
    meta_title:
      oldSeo.meta_title ??
      null,

    meta_description:
      oldSeo.meta_description ??
      null,

    canonical_url:
      oldSeo.canonical_url ??
      null,

    og_title:
      oldSeo.og_title ??
      null,

    og_description:
      oldSeo.og_description ??
      null,

    og_image:
      oldSeo.og_image ??
      null,

    schema_markup:
      oldSeo.schema_markup ??
      null,

    robots_index:
      oldSeo.robots_index ??
      true,

    robots_follow:
      oldSeo.robots_follow ??
      true,

    seo_content:
      oldSeo.seo_content ??
      null,
  };

  const seoChanged =
    !valuesEqual(
      oldSeoSnapshot,
      newSeo
    );

  /* ========================================================
     FAQ
  ======================================================== */

  const oldFaqs =
    existingProduct
      .product_faqs
      .map(
        (faq) => ({
          question:
            faq.question,

          answer:
            faq.answer,

          sort_order:
            faq.sort_order,

          is_active:
            faq.is_active,
        })
      );

  const hasFaqPayload =
    hasField(
      "faqs"
    );

  const newFaqs =
    hasFaqPayload
      ? parseFaqs(
        body.faqs
      )
        .filter(
          (faq) =>
            faq?.question?.trim() &&
            faq?.answer?.trim()
        )
        .map(
          (
            faq,
            index
          ) => ({
            question:
              faq.question.trim(),

            answer:
              faq.answer.trim(),

            sort_order:
              faq.sort_order ??
              index,

            is_active:
              faq.is_active ??
              true,
          })
        )
      : oldFaqs;

  const faqChanged =
    hasFaqPayload &&
    !valuesEqual(
      oldFaqs,
      newFaqs
    );

  /* ========================================================
     RETAINED MEDIA
  ======================================================== */

  let featuredImages =
    getRetainedMediaByType(
      "CLOSEUP_IMAGE"
    );

  let galleryImages =
    getRetainedMediaByType(
      "SLAB_IMAGE"
    );

  let applicationImages =
    getRetainedMediaByType(
      "APPLICATION_IMAGE"
    );

  let bookmatchSlipmatchImages =
    getRetainedMediaByType(
      "BOOKMATCH_SLIPMATCH"
    );

  let featuredVideos =
    getRetainedMediaByType(
      "FEATURED_VIDEO"
    );

  /* ========================================================
     NEW CLOSEUP IMAGES
  ======================================================== */

  if (
    files?.closeup_images
      ?.length
  ) {
    const uploaded =
      await uploadFiles(
        files.closeup_images,
        "ultrastones/products/featured"
      );

    featuredImages.push(
      ...uploaded
    );
  }

  /* ========================================================
     NEW SLAB IMAGES
  ======================================================== */

  if (
    files?.slab_images
      ?.length
  ) {
    const uploaded =
      await uploadFiles(
        files.slab_images,
        "ultrastones/products/gallery"
      );

    galleryImages.push(
      ...uploaded
    );
  }

  /* ========================================================
     NEW APPLICATION IMAGES
  ======================================================== */

  if (
    files?.application_images
      ?.length
  ) {
    const uploaded =
      await uploadFiles(
        files.application_images,
        "ultrastones/products/application"
      );

    applicationImages.push(
      ...uploaded
    );
  }

  /* ========================================================
     NEW BOOKMATCH / SLIPMATCH
  ======================================================== */

  if (
    files?.bookmatch_slipmatch
      ?.length
  ) {
    const uploaded =
      await uploadFiles(
        files.bookmatch_slipmatch,
        "ultrastones/products/bookmatch-slipmatch"
      );

    bookmatchSlipmatchImages.push(
      ...uploaded
    );
  }

  /* ========================================================
     PRESIGNED FEATURED VIDEOS
  ======================================================== */

  const newPresignedVideos =
    uploadedFeaturedVideos
      .filter(
        (video) =>
          video?.media_url
      )
      .map(
        (video) => ({
          media_url:
            video.media_url,

          public_id:
            video.public_id ||
            null,

          alt_text:
            video.alt_text ||
            null,
        })
      );

  featuredVideos.push(
    ...newPresignedVideos
  );

  /*
   * Prevent duplicate videos.
   */
  featuredVideos =
    Array.from(
      new Map(
        featuredVideos.map(
          (video) => [
            video.public_id ||
            video.media_url,

            video,
          ]
        )
      ).values()
    );

  /* ========================================================
     BUILD FINAL DESIRED MEDIA
  ======================================================== */

  const mediaToCreate =
    [];

  featuredImages.forEach(
    (
      image,
      index
    ) => {
      mediaToCreate.push({
        product_id:
          BigInt(id),

        media_type:
          "CLOSEUP_IMAGE",

        media_url:
          image.media_url,

        public_id:
          image.public_id ||
          null,

        alt_text:
          image.alt_text ||
          null,

        display_order:
          index,
      });
    }
  );

  galleryImages.forEach(
    (
      image,
      index
    ) => {
      mediaToCreate.push({
        product_id:
          BigInt(id),

        media_type:
          "SLAB_IMAGE",

        media_url:
          image.media_url,

        public_id:
          image.public_id ||
          null,

        alt_text:
          image.alt_text ||
          null,

        display_order:
          index,
      });
    }
  );

  applicationImages.forEach(
    (
      image,
      index
    ) => {
      mediaToCreate.push({
        product_id:
          BigInt(id),

        media_type:
          "APPLICATION_IMAGE",

        media_url:
          image.media_url,

        public_id:
          image.public_id ||
          null,

        alt_text:
          image.alt_text ||
          null,

        display_order:
          index,
      });
    }
  );

  bookmatchSlipmatchImages.forEach(
    (
      image,
      index
    ) => {
      mediaToCreate.push({
        product_id:
          BigInt(id),

        media_type:
          "BOOKMATCH_SLIPMATCH",

        media_url:
          image.media_url,

        public_id:
          image.public_id ||
          null,

        alt_text:
          image.alt_text ||
          null,

        display_order:
          index,
      });
    }
  );

  featuredVideos.forEach(
    (
      video,
      index
    ) => {
      mediaToCreate.push({
        product_id:
          BigInt(id),

        media_type:
          "FEATURED_VIDEO",

        media_url:
          video.media_url,

        public_id:
          video.public_id ||
          null,

        alt_text:
          video.alt_text ||
          null,

        display_order:
          index,
      });
    }
  );

  /* ========================================================
     MEDIA COMPARISON
  ======================================================== */

  const normalizeMediaForComparison = (
    media = []
  ) =>
    media
      .map(
        (item) => ({
          media_type:
            item.media_type ||
            null,

          media_url:
            item.media_url ||
            null,

          public_id:
            item.public_id ||
            null,

          alt_text:
            item.alt_text ||
            null,

          display_order:
            item.display_order ??
            0,
        })
      )
      .sort(
        (a, b) => {
          const typeCompare =
            String(
              a.media_type
            ).localeCompare(
              String(
                b.media_type
              )
            );

          if (
            typeCompare !== 0
          ) {
            return typeCompare;
          }

          const orderCompare =
            Number(
              a.display_order
            ) -
            Number(
              b.display_order
            );

          if (
            orderCompare !== 0
          ) {
            return orderCompare;
          }

          return String(
            a.media_url
          ).localeCompare(
            String(
              b.media_url
            )
          );
        }
      );

  const oldMediaSnapshot =
    normalizeMediaForComparison(
      existingProduct.media
    );

  const newMediaSnapshot =
    normalizeMediaForComparison(
      mediaToCreate
    );

  const mediaChanged =
    !valuesEqual(
      oldMediaSnapshot,
      newMediaSnapshot
    );

  /* ========================================================
     BUILD SCALAR PRODUCT UPDATE
  ======================================================== */

  const updateData = {};

  if (hasField("name")) {
    updateData.name =
      body.name;
  }

  if (hasField("slug")) {
    updateData.slug =
      body.slug;
  }

  if (
    hasField(
      "small_description"
    )
  ) {
    updateData.small_description =
      body.small_description ||
      null;
  }

  if (
    hasField(
      "long_description"
    )
  ) {
    updateData.long_description =
      body.long_description ||
      null;
  }

  if (
    hasField(
      "category_id"
    )
  ) {
    updateData.category_id =
      body.category_id
        ? Number(
          body.category_id
        )
        : null;
  }

  if (
    hasField(
      "pattern"
    )
  ) {
    updateData.pattern =
      body.pattern ||
      null;
  }

  if (
    hasField(
      "stone_group"
    )
  ) {
    updateData.stone_group =
      body.stone_group ||
      null;
  }

  if (
  hasField(
    "origin_country"
  )
) {
  updateData.origin_country =
    body.origin_country ||
    null;
}

// ========================================================
// VEIN COLOR
// ========================================================

if (hasField("vein_color")) {
  updateData.vein_color =
    typeof body.vein_color === "string"
      ? body.vein_color.trim() || null
      : null;
}

if (
  hasField(
    "pantone_colour"
  )
) {
  updateData.pantone_colour =
    body.pantone_colour ||
    null;
}

  if (
    hasField(
      "variation_level"
    )
  ) {
    updateData.variation_level =
      body.variation_level ||
      null;
  }

  if (
    hasField(
      "sealer"
    )
  ) {
    updateData.sealer =
      body.sealer ||
      null;
  }

  if (
    hasField(
      "finishes_available"
    )
  ) {
    updateData.finishes_available =
      parseArray(
        body.finishes_available
      );
  }

  if (
    hasField(
      "thicknesses_cm"
    )
  ) {
    updateData.thicknesses_cm =
      parseArray(
        body.thicknesses_cm
      );
  }

  if (
    hasField(
      "average_sizes_inches"
    )
  ) {
    updateData.average_sizes_inches =
      parseArray(
        body.average_sizes_inches
      );
  }

  if (
    hasField(
      "translucent"
    )
  ) {
    updateData.translucent =
      toBool(
        body.translucent
      );
  }

  if (
    hasField(
      "cut_to_size"
    )
  ) {
    updateData.cut_to_size =
      toBool(
        body.cut_to_size
      );
  }

  /* ========================================================
     APPLICATIONS
  ======================================================== */

  const booleanFields = [
    "color_enhancing",
    "countertops_vanities",
    "interior_floor",
    "interior_wall",
    "shower_wall",
    "shower_floor",
    "exterior_floor",
    "exterior_wall",
    "pool_fountain",
    "fireplace",
    "furniture_top",
    "silica_warning",
    "is_featured",
    "is_trending",
    "is_new_arrival",
  ];

  booleanFields.forEach(
    (field) => {
      if (
        hasField(field)
      ) {
        updateData[field] =
          toBool(
            body[field]
          );
      }
    }
  );

  /* ========================================================
     SILICA
  ======================================================== */

  if (
    hasField(
      "silica_warning_message"
    )
  ) {
    updateData.silica_warning_message =
      body.silica_warning_message ||
      null;
  }

  if (
    hasField(
      "silica_datasheet_url"
    )
  ) {
    updateData.silica_datasheet_url =
      silicaDatasheetUrl;
  }

  /* ========================================================
     PERFORMANCE
  ======================================================== */

  const nullableFields = [
    "abrasion_resistance",
    "stain_resistance",
    "etching_resistance",
    "heat_resistance",
    "uv_resistance",
    "color_range",
    "movement_index",
  ];

  nullableFields.forEach(
    (field) => {
      if (
        hasField(field)
      ) {
        updateData[field] =
          body[field] ||
          null;
      }
    }
  );

  /* ========================================================
     DETECT PRODUCT FIELD CHANGES
  ======================================================== */

  const productAuditFields =
    Array.from(
      new Set([
        "name",
        ...Object.keys(
          updateData
        ),
      ])
    );

  const oldProductSnapshot =
    productAuditFields.reduce(
      (
        acc,
        field
      ) => {
        acc[field] =
          existingProduct[
          field
          ];

        return acc;
      },
      {}
    );

  const newProductSnapshot =
    productAuditFields.reduce(
      (
        acc,
        field
      ) => {
        if (
          Object.prototype.hasOwnProperty.call(
            updateData,
            field
          )
        ) {
          acc[field] =
            updateData[field];
        } else {
          acc[field] =
            existingProduct[
            field
            ];
        }

        return acc;
      },
      {}
    );

  const productChanged =
    !valuesEqual(
      oldProductSnapshot,
      newProductSnapshot
    );

  /* ========================================================
     SEO UPDATE
  ======================================================== */

  if (seoChanged) {
    await auditService.track({
      audit,

      action:
        "UPDATE",

      resourceType:
        "PRODUCT_SEO",

      resourceId:
        BigInt(id),

      moduleName:
        "Stone Management",

      oldValues:
        oldSeoSnapshot,

      operation:
        async () => {
          await prisma
            .stone_product_seo
            .upsert({
              where: {
                product_id:
                  BigInt(id),
              },

              create: {
                product_id:
                  BigInt(id),

                ...newSeo,
              },

              update:
                newSeo,
            });

          return newSeo;
        },
    });
  }

  /* ========================================================
     FAQ UPDATE
  ======================================================== */

  if (faqChanged) {
    await auditService.track({
      audit,

      action:
        "UPDATE",

      resourceType:
        "PRODUCT_FAQ",

      resourceId:
        BigInt(id),

      moduleName:
        "Stone Management",

      oldValues: {
        faqs:
          oldFaqs,
      },

      operation:
        async () => {
          await prisma
            .product_faqs
            .deleteMany({
              where: {
                product_id:
                  BigInt(id),
              },
            });

          if (
            newFaqs.length >
            0
          ) {
            await prisma
              .product_faqs
              .createMany({
                data:
                  newFaqs.map(
                    (faq) => ({
                      ...faq,

                      product_id:
                        BigInt(id),
                    })
                  ),
              });
          }

          return {
            faqs:
              newFaqs,
          };
        },
    });
  }

  /* ========================================================
     PRODUCT UPDATE
  ======================================================== */

  if (productChanged) {
    await auditService.track({
      audit,

      action:
        "UPDATE",

      resourceType:
        "PRODUCT",

      resourceId:
        existingProduct.id,

      moduleName:
        "Stone Management",

      oldValues:
        serializeBigInt(
          oldProductSnapshot
        ),

      operation:
        async () => {
          const updated =
            await prisma
              .stone_products
              .update({
                where: {
                  id:
                    BigInt(id),
                },

                data:
                  updateData,
              });

          /*
           * IMPORTANT:
           *
           * Return exactly the same field shape
           * as oldProductSnapshot.
           *
           * No SEO.
           * No FAQ.
           * No media.
           * No updated_at false-positive.
           */
          return productAuditFields.reduce(
            (
              acc,
              field
            ) => {
              acc[field] =
                updated[
                field
                ];

              return acc;
            },
            {}
          );
        },
    });
  }

  /* ========================================================
     MEDIA UPDATE
  ======================================================== */

  if (mediaChanged) {
    await auditService.track({
      audit,

      action:
        "UPDATE",

      resourceType:
        "PRODUCT_MEDIA",

      resourceId:
        BigInt(id),

      moduleName:
        "Stone Management",

      oldValues: {
        media:
          oldMediaSnapshot,
      },

      operation:
        async () => {
          await prisma
            .stone_product_media
            .deleteMany({
              where: {
                product_id:
                  BigInt(id),
              },
            });

          if (
            mediaToCreate.length >
            0
          ) {
            await prisma
              .stone_product_media
              .createMany({
                data:
                  mediaToCreate,
              });
          }

          return {
            media:
              newMediaSnapshot,
          };
        },
    });
  }

  /* ========================================================
     FINAL PRODUCT
  ======================================================== */

  const finalProduct =
    await prisma.stone_products.findUnique({
      where: {
        id:
          BigInt(id),
      },

      include: {
        stone_product_seo:
          true,

        media: {
          orderBy: [
            {
              media_type:
                "asc",
            },
            {
              display_order:
                "asc",
            },
          ],
        },

        product_faqs: {
          orderBy: {
            sort_order:
              "asc",
          },
        },
      },
    });

  console.timeEnd(
    `UPDATE_PRODUCT_TOTAL_${id}`
  );

  return serializeBigInt(
    finalProduct
  );
};


const deleteProduct = async (id, audit = {}) => {

  const existingProduct =
    await prisma.stone_products.findUnique({

      where: {
        id: BigInt(id)
      },

      include: {
        media: true
      }

    });

  if (!existingProduct) {

    throw new Error(
      "Product not found"
    );

  }

  return await auditService.track({

    audit,

    action: "DELETE",

    resourceType:
      "PRODUCT",

    resourceId:
      existingProduct.id,

    moduleName:
      "Stone Management",

    oldValues:
      serializeBigInt(
        existingProduct
      ),

    operation: () =>
      prisma.stone_products.update({

        where: {
          id: BigInt(id)
        },

        data: {
          is_active: false
        }

      })

  });

};

const makeSlug = (value) => {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

const bulkCreateProducts = async (
  products,
  audit = {}
) => {
  return await auditService.track({
    audit,

    action: "BULK_CREATE",

    resourceType: "PRODUCT",

    moduleName: "Stone Management",

    operation: async () => {
      if (!Array.isArray(products) || products.length === 0) {
        return serialize({
          count: 0,
          products: [],
        });
      }

      /*
       * Generate the base slugs from the supplied slug or product name.
       */
      const preparedProducts = products.map(
        (product, index) => {
          const baseSlug =
            makeSlug(product.slug || product.name) ||
            `stone-product-${index + 1}`;

          return {
            ...product,
            baseSlug,
          };
        }
      );

      /*
       * Get existing slugs beginning with any of the uploaded base slugs.
       *
       * Fetching all slugs is acceptable when the products table is not
       * extremely large. It also correctly detects values such as:
       * calacatta-gold
       * calacatta-gold-2
       * calacatta-gold-3
       */
      const existingProducts =
        await prisma.stone_products.findMany({
          select: {
            slug: true,
          },
        });

      const usedSlugs = new Set(
        existingProducts
          .map((product) => product.slug)
          .filter(Boolean)
      );

      /*
       * Assign a unique slug before starting the transaction.
       * The Set also catches duplicate rows inside the current upload.
       */
      const productsWithUniqueSlugs =
        preparedProducts.map((product) => {
          let uniqueSlug = product.baseSlug;
          let counter = 2;

          while (usedSlugs.has(uniqueSlug)) {
            uniqueSlug = `${product.baseSlug}-${counter}`;
            counter += 1;
          }

          usedSlugs.add(uniqueSlug);

          const {
            baseSlug,
            ...cleanProduct
          } = product;

          return {
            ...cleanProduct,
            slug: uniqueSlug,
          };
        });

      const createdProducts =
        await prisma.$transaction(
          productsWithUniqueSlugs.map(
            (product) =>
              prisma.stone_products.create({
                data: {
                  name: product.name,
                  slug: product.slug,

                  category_id:
                    product.category_id,

                  stone_group:
                    product.stone_group,

                  origin_country:
                    product.origin_country,

                    vein_color:
  typeof product.vein_color === "string"
    ? product.vein_color.trim() || null
    : null,

                  abrasion_resistance:
                    product.abrasion_resistance,

                  stain_resistance:
                    product.stain_resistance,

                  etching_resistance:
                    product.etching_resistance,

                  heat_resistance:
                    product.heat_resistance,

                  uv_resistance:
                    product.uv_resistance,

                  color_range:
                    product.color_range,

                  movement_index:
                    product.movement_index,

                  color_enhancing:
                    product.color_enhancing,

                  countertops_vanities:
                    product.countertops_vanities,

                  interior_floor:
                    product.interior_floor,

                  fireplace:
                    product.fireplace,

                  shower_wall:
                    product.shower_wall,

                  shower_floor:
                    product.shower_floor,

                  exterior_floor:
                    product.exterior_floor,

                  exterior_wall:
                    product.exterior_wall,

                  pool_fountain:
                    product.pool_fountain,

                  furniture_top:
                    product.furniture_top,

                  translucent:
                    product.translucent,

                  cut_to_size:
                    product.cut_to_size,

                  pattern:
                    product.pattern,

                  sealer:
                    product.sealer,

                  thicknesses_cm:
                    product.thicknesses_cm,

                  finishes_available:
                    product.finishes_available,

                  average_sizes_inches:
                    product.average_sizes_inches,

                  is_active: true,

                  stone_product_seo: {
                    create: {
                      meta_title:
                        product.name,

                      meta_description:
                        product.name,

                      robots_index: true,

                      robots_follow: true,
                    },
                  },
                },
              })
          )
        );

      return serialize({
        count: createdProducts.length,
        products: createdProducts,
      });
    },
  });
};

const bulkDeactivateProducts = async (
  ids,
  audit = {}
) => {

  return await auditService.track({

    audit,

    action: "BULK_DEACTIVATE",

    resourceType: "PRODUCT",

    moduleName:
      "Stone Management",

    oldValues:
      await prisma.stone_products.findMany({
        where: {
          id: {
            in: ids.map(Number),
          },
        },
        include: {
          stone_product_seo: true,
        },
      }),

    operation: async () => {

      const products =
        await prisma.stone_products.findMany({
          where: {
            id: {
              in: ids.map(Number),
            },
          },
          select: {
            id: true,
            name: true,
            slug: true,
            is_active: true,
          },
        });

      await prisma.stone_products.updateMany({
        where: {
          id: {
            in: ids.map(Number),
          },
        },
        data: {
          is_active: false,
        },
      });

      return serialize({
        count: products.length,
        products,
      });

    },
  });

};

const updateProductStatus = async (
  id,
  is_active
) => {

  const product =
    await prisma.stone_products.update({
      where: {
        id: Number(id),
      },
      data: {
        is_active: Boolean(is_active),

        ...(Boolean(is_active) === false && {
          is_published: false,
        }),
      },
    });

  return serialize(product);
};

const updatePublishStatus = async (
  id,
  is_published,
  audit = {}
) => {

  return await auditService.track({

    audit,

    action: "UPDATE",

    resourceType: "PRODUCT_PUBLISH",

    resourceId: BigInt(id),

    moduleName: "Stone Management",

    oldValues:
      await prisma.stone_products.findUnique({
        where: {
          id: BigInt(id),
        },
        select: {
          id: true,
          name: true,
          is_published: true,
        },
      }),

    operation: async () => {

      return await prisma.stone_products.update({

        where: {
          id: BigInt(id),
        },

        data: {
          is_published,
        },

        select: {
          id: true,
          name: true,
          is_published: true,
        },

      });

    },

  });

};

const bulkPublishProducts = async (
  ids,
  is_published,
  audit = {}
) => {

  return await auditService.track({

    audit,

    action: "BULK_UPDATE",

    resourceType: "PRODUCT_PUBLISH",

    moduleName: "Stone Management",

    oldValues:
      await prisma.stone_products.findMany({

        where: {
          id: {
            in: ids.map(Number),
          },
        },

        select: {
          id: true,
          name: true,
          is_published: true,
        },

      }),

    operation: async () => {

      await prisma.stone_products.updateMany({

        where: {
          id: {
            in: ids.map(Number),
          },
        },

        data: {
          is_published,
        },

      });

      return {
        count: ids.length,
        is_published,
      };

    },

  });

};

const deleteStoneProductMedia = async (mediaId) => {

  // 1. Find media
  const media =
    await prisma.stone_product_media.findUnique({
      where: {
        id: BigInt(mediaId),
      },
    });

  if (!media) {
    throw new Error("Media not found.");
  }

  // 2. Delete from R2
  if (media.public_id) {
    await deleteFileFromR2(media.public_id);
  }

  // 3. Delete DB record
  await prisma.stone_product_media.delete({
    where: {
      id: BigInt(mediaId),
    },
  });

  return media;
};


const getMediaBase64 = async (imageUrl) => {
  const ALLOWED_HOSTS = new Set([
    "cdn.ultrastone.in",
  ]);

  const ALLOWED_IMAGE_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/avif",
    "image/gif",
  ]);

  const MAX_IMAGE_SIZE = 20 * 1024 * 1024;
  const FETCH_TIMEOUT = 15000;

  // Validate input.
  if (
    typeof imageUrl !== "string" ||
    !imageUrl.trim()
  ) {
    throw new Error("Invalid image URL");
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(imageUrl.trim());
  } catch {
    throw new Error("Invalid image URL");
  }

  // Allow only HTTPS.
  if (parsedUrl.protocol !== "https:") {
    throw new Error("Image URL is not allowed");
  }

  // Allow only trusted CDN domains.
  if (!ALLOWED_HOSTS.has(parsedUrl.hostname)) {
    throw new Error("Image URL is not allowed");
  }

  // Block credentials and non-standard ports.
  if (
    parsedUrl.username ||
    parsedUrl.password ||
    (parsedUrl.port && parsedUrl.port !== "443")
  ) {
    throw new Error("Image URL is not allowed");
  }

  // Restrict requests to existing product media paths.
  // Also support Cloudflare image transformations.
  const pathname = parsedUrl.pathname;

  const isDirectMedia =
    pathname.startsWith("/ultrastones/");

  const isTransformedMedia =
    /^\/cdn-cgi\/image\/[a-zA-Z0-9=,._-]+\/ultrastones\//.test(
      pathname
    );

  if (!isDirectMedia && !isTransformedMedia) {
    throw new Error("Image URL is not allowed");
  }

  // Fetch without following redirects.
  let response;

  try {
    response = await fetch(parsedUrl.href, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
      headers: {
        Accept: "image/*",
      },
    });
  } catch (error) {
    if (
      error.name === "TimeoutError" ||
      error.name === "AbortError"
    ) {
      throw new Error("Image request timed out");
    }

    throw new Error("Unable to fetch image");
  }

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Unable to fetch image");
  }

  // Validate response content type.
  const contentType = (
    response.headers.get("content-type") || ""
  )
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
    await response.body?.cancel();
    throw new Error("Unsupported image type");
  }

  // Reject oversized images before downloading,
  // when Content-Length is available.
  const contentLength = Number(
    response.headers.get("content-length")
  );

  if (contentLength > MAX_IMAGE_SIZE) {
    await response.body?.cancel();
    throw new Error("Image exceeds maximum allowed size");
  }

  if (!response.body) {
    throw new Error("Unable to fetch image");
  }

  // Stream the response and enforce the size limit
  // even when Content-Length is missing.
  const reader = response.body.getReader();

  const chunks = [];
  let totalSize = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalSize += value.byteLength;

      if (totalSize > MAX_IMAGE_SIZE) {
        throw new Error(
          "Image exceeds maximum allowed size"
        );
      }

      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    await reader.cancel().catch(() => {});

    if (
      error.name === "TimeoutError" ||
      error.name === "AbortError"
    ) {
      throw new Error("Image request timed out");
    }

    throw error;
  } finally {
    reader.releaseLock();
  }

  if (totalSize === 0) {
    throw new Error("Unable to fetch image");
  }

  const buffer = Buffer.concat(chunks, totalSize);

  // Preserve the existing frontend response format.
  return {
    base64: `data:${contentType};base64,${buffer.toString("base64")}`,
  };
};


const shuffleArray = (items) => {

  const shuffledItems = [...items];

  for (let index = shuffledItems.length - 1; index > 0; index -= 1) {

    const randomIndex = Math.floor(Math.random() * (index + 1));

    [shuffledItems[index], shuffledItems[randomIndex]] = [

      shuffledItems[randomIndex],

      shuffledItems[index],

    ];

  }

  return shuffledItems;

};

const getBrowseProducts = async (limit = 6) => {
  const safeLimit = Math.min(
    Math.max(Number(limit) || 6, 1),
    20
  );

  // Get all active parent categories
  const categories =
    await prisma.stone_categories.findMany({
      where: {
        is_active: true,
        parent_id: null,
      },

      select: {
        id: true,
        name: true,
        slug: true,
      },
    });

  if (categories.length === 0) {
    return [];
  }

  // Randomize category order
  const shuffledCategories =
    shuffleArray(categories);

  const categoryProducts = [];

  /*
   * Loop through randomized categories until we collect
   * the requested number of products.
   *
   * This avoids querying every category when only 6
   * products are needed.
   */
  for (const category of shuffledCategories) {
    if (categoryProducts.length >= safeLimit) {
      break;
    }

    try {
      const productWhere = {
        category_id: category.id,
        is_active: true,
        is_published: true,

        // Product must have at least one close-up image
        media: {
          some: {
            media_type: "CLOSEUP_IMAGE",
          },
        },
      };

      // Count eligible products in this category
      const productCount =
        await prisma.stone_products.count({
          where: productWhere,
        });

      if (productCount === 0) {
        continue;
      }

      // Choose a random product position
      const randomSkip =
        Math.floor(Math.random() * productCount);

      const product =
        await prisma.stone_products.findFirst({
          where: productWhere,

          skip: randomSkip,

          /*
           * An orderBy is important when using skip,
           * otherwise database ordering may be inconsistent.
           */
          orderBy: {
            id: "asc",
          },

          select: {
            id: true,
            product_id: true,
            name: true,
            slug: true,
            small_description: true,
            stone_group: true,
            pattern: true,
            origin_country: true,
            variation_level: true,
            thicknesses_cm: true,
            finishes_available: true,
            is_active: true,
            is_published: true,
            created_at: true,

            media: {
              where: {
                media_type: "CLOSEUP_IMAGE",
              },

              orderBy: {
                display_order: "asc",
              },

              take: 1,

              select: {
                id: true,
                media_url: true,
                alt_text: true,
                display_order: true,
              },
            },
          },
        });

      if (!product) {
        continue;
      }

      categoryProducts.push({
        ...product,

        closeup_image:
          product.media?.[0]?.media_url || null,

        category: {
          id: category.id,
          name: category.name,
          slug: category.slug,
        },
      });
    } catch (error) {
      console.error(
        `Browse product failed for category ${category.slug}:`,
        error
      );
    }
  }

  // Randomize final result order
  return serializeBigInt(
    shuffleArray(categoryProducts)
  );
};


 module.exports = {
  getStones,
  getCategoryProducts,
  getProductDetails,

  // CMS ADMIN
  getAdminStones,
  getAdminCategoryProducts,
  getAdminProductDetails,

  searchProducts,

  createCategory,
  updateCategory,

  createProduct,
  updateProduct,
  deleteProduct,
  bulkCreateProducts,
  bulkDeactivateProducts,
  updateProductStatus,
  updatePublishStatus,
  bulkPublishProducts,
  deleteStoneProductMedia,
  getMediaBase64,
  getBrowseProducts,
};
