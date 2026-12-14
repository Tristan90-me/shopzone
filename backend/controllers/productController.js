const mongoose = require('mongoose');
const Product = require('../models/Product');
const { cloudinary } = require('../config/cloudinary');

const MAX_IMAGES = 10;

// A problem with the submitted product that is safe to show the admin.
class ProductInputError extends Error {}

function requiredText(body, key, label, max) {
  const value = body[key];
  if (typeof value !== 'string' || !value.trim()) throw new ProductInputError(`${label} is required`);
  const text = value.trim();
  if (text.length > max) throw new ProductInputError(`${label} must be at most ${max} characters`);
  return text;
}

function optionalText(body, key, label, max) {
  const value = body[key];
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new ProductInputError(`${label} must be text`);
  const text = value.trim();
  if (text.length > max) throw new ProductInputError(`${label} must be at most ${max} characters`);
  return text;
}

function toNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value.trim());
  return NaN;
}

// Checks the text and number fields of a product form. Throws ProductInputError.
function readProductFields(body = {}) {
  const name = requiredText(body, 'name', 'Name', 150);
  const category = requiredText(body, 'category', 'Category', 60);
  const description = optionalText(body, 'description', 'Description', 5000);

  const price = toNumber(body.price);
  if (!Number.isFinite(price) || price <= 0 || price > 10000000) {
    throw new ProductInputError('Price must be a number greater than 0');
  }

  const stock = toNumber(body.stock);
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
    throw new ProductInputError('Stock must be a whole number of 0 or more');
  }

  return { name, category, description, price: Math.round(price * 100) / 100, stock };
}

// Images the request just uploaded to Cloudinary.
function uploadedImages(req) {
  const files = Array.isArray(req.files) ? req.files : [];
  return {
    urls: files.map(f => f.path),
    publicIds: files.map(f => f.filename).filter(Boolean),
  };
}

async function destroyImages(publicIds) {
  for (const pid of publicIds) {
    try { await cloudinary.uploader.destroy(pid); } catch (err) {
      console.error('Cloudinary delete failed for', pid, err.message);
    }
  }
}

// The product's current image URLs (older products only have `image`).
function currentImages(product) {
  if (product.images && product.images.length) return [...product.images];
  return product.image ? [product.image] : [];
}

// Every Cloudinary public id this product has stored.
function storedPublicIds(product) {
  const ids = [...(product.imagePublicIds || [])];
  const legacy = product.get('imagePublicId');
  if (legacy && !ids.includes(legacy)) ids.push(legacy);
  return ids;
}

// Cloudinary URLs end in /<public id>.<ext>, so match an image to its id by URL
// instead of trusting the two arrays to stay in the same order.
function publicIdForUrl(url, publicIds) {
  if (typeof url !== 'string') return undefined;
  const path = url.split('?')[0];
  return publicIds.find(pid => path.endsWith('/' + pid) || path.includes('/' + pid + '.'));
}

function respondWithError(res, err, label) {
  if (err instanceof ProductInputError) return res.status(400).json({ message: err.message });
  if (err instanceof mongoose.Error.ValidationError) return res.status(400).json({ message: 'Invalid product data' });
  console.error(label, err);
  res.status(500).json({ message: 'Server error' });
}

// Search text is matched as plain text, never as a pattern
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/products?search=&category=
exports.getProducts = async (req, res) => {
  try {
    const { search, category } = req.query;
    if ((search !== undefined && typeof search !== 'string') ||
        (category !== undefined && typeof category !== 'string')) {
      return res.status(400).json({ message: 'Invalid search' });
    }
    if ((search && search.length > 100) || (category && category.length > 60)) {
      return res.status(400).json({ message: 'Search is too long' });
    }

    const filter = {};
    const text = (search || '').trim();
    if (text) {
      // Same as the shop's own search box: name or category contains the text
      const pattern = { $regex: escapeRegex(text), $options: 'i' };
      filter.$or = [{ name: pattern }, { category: pattern }];
    }
    if (category) filter.category = category;
    const products = await Product.find(filter).sort({ createdAt: -1 });
    res.json(products);
  } catch (err) {
    console.error('Get products error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/:id
exports.getProduct = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Product not found' });
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });
    res.json(product);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/products (admin)
exports.createProduct = async (req, res) => {
  const uploaded = uploadedImages(req);
  try {
    const fields = readProductFields(req.body);
    if (uploaded.urls.length > MAX_IMAGES) {
      throw new ProductInputError(`A product can have at most ${MAX_IMAGES} images`);
    }

    const product = await Product.create({
      ...fields,
      image: uploaded.urls[0] || '',
      images: uploaded.urls,
      imagePublicIds: uploaded.publicIds,
    });

    res.status(201).json(product);
  } catch (err) {
    // Nothing was saved, so don't leave the new uploads behind on Cloudinary
    await destroyImages(uploaded.publicIds);
    respondWithError(res, err, 'Create product error:');
  }
};

// PUT /api/products/:id (admin)
// Body: the product fields, plus keptImages (JSON array of the existing image
// URLs to keep, in order) and any new files under "images".
exports.updateProduct = async (req, res) => {
  const uploaded = uploadedImages(req);
  try {
    const product = mongoose.isValidObjectId(req.params.id)
      ? await Product.findById(req.params.id)
      : null;
    if (!product) {
      await destroyImages(uploaded.publicIds);
      return res.status(404).json({ message: 'Product not found' });
    }

    const fields = readProductFields(req.body);

    const existing = currentImages(product);
    let kept = existing;
    if (req.body.keptImages !== undefined) {
      let requested;
      try { requested = JSON.parse(req.body.keptImages); } catch { requested = null; }
      if (!Array.isArray(requested)) throw new ProductInputError('Invalid image list');
      // Only images the product already has can be kept; ignore anything else
      kept = [...new Set(requested)].filter(url => existing.includes(url));
    }

    const images = [...kept, ...uploaded.urls];
    if (images.length > MAX_IMAGES) {
      throw new ProductInputError(`A product can have at most ${MAX_IMAGES} images`);
    }

    const knownIds = storedPublicIds(product);
    const keptIds = kept.map(url => publicIdForUrl(url, knownIds)).filter(Boolean);
    const removedIds = existing
      .filter(url => !kept.includes(url))
      .map(url => publicIdForUrl(url, knownIds))
      .filter(pid => pid && !keptIds.includes(pid));

    product.set({
      ...fields,
      images,
      imagePublicIds: [...keptIds, ...uploaded.publicIds],
      image: images[0] || '',
    });
    await product.save();

    // Only delete the removed images once the product no longer points at them
    await destroyImages(removedIds);

    res.json(product);
  } catch (err) {
    await destroyImages(uploaded.publicIds);
    respondWithError(res, err, 'Update product error:');
  }
};

// DELETE /api/products/:id (admin)
exports.deleteProduct = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Product not found' });
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });

    await product.deleteOne();
    // Delete all images from Cloudinary (including the old single-image field)
    await destroyImages(storedPublicIds(product));
    res.json({ message: 'Product deleted' });
  } catch (err) {
    console.error('Delete product error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/products/best-sellers
exports.getBestSellers = async (req, res) => {
  try {
    const Order = require('../models/Order');

    const topSellers = await Order.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $unwind: '$items' },
      { $match: { 'items.product': { $exists: true, $type: 'objectId' } } },
      { $group: { _id: '$items.product', totalSold: { $sum: '$items.quantity' } } },
      { $sort: { totalSold: -1 } },
      { $limit: 8 },
    ]);

    if (!topSellers || topSellers.length === 0) return res.json([]);

    const results = [];
    for (const seller of topSellers) {
      const product = await Product.findById(seller._id);
      if (product) results.push({ ...product.toObject(), totalSold: seller.totalSold });
    }

    res.json(results);
  } catch (err) {
    console.error('Best sellers error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports._test = { readProductFields, publicIdForUrl };
