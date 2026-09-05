import dbConnectionPromise from "../config/db.js";
import { asyncHandler, getCursorResults, getCursorPaginationParams, sendCursorPaginatedResponse, sendSuccess } from '../utils/paginationHelper.js';
import { handleValidationErrors, validateIdExists, createError } from '../utils/validationHelper.js';
import { IDENTIFIER } from "../config/env.js";
import { Vimeo } from '@vimeo/vimeo';
import logger from "../libs/logger.js";

import { ContentType } from "../utils/enums.js"

import { clearCache, getOrSetCache } from "../utils/cache.js";

const vimeoClient = new Vimeo(null, null, IDENTIFIER);


// --- Categories ---

export const createCategory = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { category_name } = req.body;
    const db = await dbConnectionPromise;

    const [[existing]] = await db.query('SELECT 1 FROM categories WHERE category_name = ? LIMIT 1', [category_name]);
    if (existing) throw createError('Category name already exists', 400);

    const [result] = await db.query('INSERT INTO categories (category_name) VALUES (?)', [category_name]);
    
    await Promise.all([
        clearCache('admin_categories:*'),
        clearCache('admin_categories_subcategories:*'),
        clearCache('user_categories:*')
    ]);
    sendSuccess(res, result.insertId);
});

export const getCategories = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const cacheKey = `admin_categories:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        return await getCursorResults(db, 'SELECT * FROM categories', [], cursor, limit);
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const getContentCollections = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const cacheKey = `admin_content_collection_map:content_id=${id}`;

    const collectionIds = await getOrSetCache(cacheKey, async () => {
        // 1. Get Database Connection
        const db = await dbConnectionPromise;

        // 2. Query MySQL directly
        // Using a JOIN to get the human-readable collection name along with the ID
        const [rows] = await db.query(`
            SELECT 
                map.collection_id as id
            FROM content_collection_map map
            LEFT JOIN collections c ON map.collection_id = c.id
            WHERE map.content_id = ?
        `, [id]);

        // 3. Return collection IDs
        return rows.map(row => row.id);
    });

    sendSuccess(res, collectionIds);
});

export const updateCategory = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { category_name } = req.body;
    const db = await dbConnectionPromise;

    if (category_name) {
        const [[existing]] = await db.query('SELECT 1 FROM categories WHERE category_name = ? AND id != ? LIMIT 1', [category_name, id]);
        if (existing) throw createError('Category name already exists', 400);
    }
    
    await db.query('UPDATE categories SET category_name = ? WHERE id = ?', [category_name, id]);
    
    await Promise.all([
        clearCache('admin_categories:*'),
        clearCache('admin_categories_subcategories:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*'),
        clearCache('user_categories:*')
    ]);
    sendSuccess(res, id);
});

export const deleteCategory = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'categories', id);
    await db.query('DELETE FROM categories WHERE id = ?', [id]);
    
    await Promise.all([
        clearCache('admin_categories:*'),
        clearCache('admin_categories_subcategories:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*'),
        clearCache('user_categories:*')
    ]);
    sendSuccess(res, null);
});

// --- Sub-Categories ---

export const createSubCategory = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { category_id, sub_category_name } = req.body;
    const db = await dbConnectionPromise;

    const [[existing]] = await db.query('SELECT 1 FROM sub_categories WHERE sub_category_name = ? AND category_id = ? LIMIT 1', [sub_category_name, category_id]);
    if (existing) throw createError('Sub-category name already exists in this category', 400);
    
    await validateIdExists(db, 'categories', category_id, 'Parent category not found');

    const [result] = await db.query('INSERT INTO sub_categories (category_id, sub_category_name) VALUES (?, ?)', [category_id, sub_category_name]);
    
    await Promise.all([
        clearCache('admin_subcategories:*'),
        clearCache('admin_categories_subcategories:*'),
        clearCache('user_categories:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, result.insertId);
});

export const getSubCategories = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const { category_id } = req.query;
    const cacheKey = `admin_subcategories:category_id=${category_id || 'all'}:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        let query = 'SELECT sc.*, c.category_name FROM sub_categories sc JOIN categories c ON sc.category_id = c.id';
        const params = [];
        if (category_id) {
            query += ' WHERE sc.category_id = ?';
            params.push(category_id);
        }
        return await getCursorResults(db, query, params, cursor, limit, 'sc.id');
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const updateSubCategory = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { category_id, sub_category_name } = req.body;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'sub_categories', id);
    if (category_id) await validateIdExists(db, 'categories', category_id, 'Parent category not found');

    if (sub_category_name) {
        const [[existing]] = await db.query('SELECT 1 FROM sub_categories WHERE sub_category_name = ? AND id != ? LIMIT 1', [sub_category_name, id]);
        if (existing) throw createError('Sub-category name already exists', 400);
    }

    await db.query('UPDATE sub_categories SET sub_category_name = COALESCE(?, sub_category_name), category_id = COALESCE(?, category_id) WHERE id = ?', [sub_category_name, category_id, id]);
    
    await Promise.all([
        clearCache('admin_subcategories:*'),
        clearCache('admin_categories_subcategories:*'),
        clearCache('user_categories:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, id);
});

export const deleteSubCategory = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'sub_categories', id);
    await db.query('DELETE FROM sub_categories WHERE id = ?', [id]);
    
    await Promise.all([
        clearCache('admin_subcategories:*'),
        clearCache('admin_categories_subcategories:*'),
        clearCache('user_categories:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, null);
});

// --- Collections ---

export const createCollection = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { collection_name, slug } = req.body;
    const db = await dbConnectionPromise;

    const [[existingSlug]] = await db.query('SELECT 1 FROM collections WHERE slug = ? LIMIT 1', [slug]);
    if (existingSlug) throw createError('Slug already exists', 400);

    const [result] = await db.query('INSERT INTO collections (collection_name, slug) VALUES (?, ?)', [collection_name, slug]);
    
    await Promise.all([
        clearCache('admin_collections:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, result.insertId);
});

export const getCollections = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const cacheKey = `admin_collections:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        return await getCursorResults(db, 'SELECT * FROM collections', [], cursor, limit);
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const updateCollection = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { collection_name, slug } = req.body;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'collections', id);

    if (slug) {
        const [[existingSlug]] = await db.query('SELECT 1 FROM collections WHERE slug = ? AND id != ? LIMIT 1', [slug, id]);
        if (existingSlug) throw createError('Slug already exists', 400);
    }

    await db.query('UPDATE collections SET collection_name = COALESCE(?, collection_name), slug = COALESCE(?, slug) WHERE id = ?', [collection_name, slug, id]);
    
    await Promise.all([
        clearCache('admin_collections:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, id);
});

export const deleteCollection = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'collections', id);
    await db.query('DELETE FROM collections WHERE id = ?', [id]);
    
    await Promise.all([
        clearCache('admin_collections:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, null);
});

// --- Content ---

export const createContent = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { title, description, thumbnail_url, backdrop_url, content_type, rating, release_date, is_active } = req.body;
    const db = await dbConnectionPromise;

    const [[existing]] = await db.query('SELECT 1 FROM content WHERE title = ? LIMIT 1', [title]);
    if (existing) throw createError('Content title already exists', 400);

    const [result] = await db.query(
        'INSERT INTO content (title, description, thumbnail_url, backdrop_url, content_type, rating, release_date, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [title, description, thumbnail_url, backdrop_url, content_type, rating, release_date, is_active !== undefined ? is_active : true]
    );
    
    await Promise.all([
        clearCache('admin_content:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*'),
        clearCache('user_search:*')
    ]);
    sendSuccess(res, result.insertId);
});

export const getContents = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const { content_type } = req.query;
    const cacheKey = `admin_content:content_type=${content_type || 'all'}:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        let query = `
            SELECT c.*, 
            (SELECT GROUP_CONCAT(col.collection_name) 
             FROM content_collection_map m 
             JOIN collections col ON m.collection_id = col.id 
             WHERE m.content_id = c.id) as collections
            FROM content c
        `;
        const params = [];
        if (content_type) {
            query += ' WHERE c.content_type = ?';
            params.push(content_type);
        }
        
        const { result, nextCursor, hasMore } = await getCursorResults(db, query, params, cursor, limit, 'c.id');
        
        // Convert comma-separated string to array for each record
        const formattedResult = result.map(item => ({
            ...item,
            collections: item.collections ? item.collections.split(',') : []
        }));

        return { result: formattedResult, nextCursor, hasMore };
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const updateContent = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { title, description, thumbnail_url, backdrop_url, content_type, rating, release_date, is_active } = req.body;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'content', id);

    if (title) {
        const [[existing]] = await db.query('SELECT 1 FROM content WHERE title = ? AND id != ? LIMIT 1', [title, id]);
        if (existing) throw createError('Content title already exists', 400);
    }

    await db.query(
        `UPDATE content SET title = COALESCE(?, title), description = COALESCE(?, description), thumbnail_url = COALESCE(?, thumbnail_url),
        backdrop_url = COALESCE(?, backdrop_url), content_type = COALESCE(?, content_type), rating = COALESCE(?, rating), release_date = COALESCE(?, release_date), is_active = COALESCE(?, is_active) WHERE id = ?`,
        [title, description, thumbnail_url, backdrop_url, content_type, rating, release_date, is_active, id]
    );    
    await Promise.all([
        clearCache('admin_content:*'),
        clearCache(`user_content_details:${id}`),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*'),
        clearCache('user_search:*'),
        clearCache('user_home_sliders')
    ]);
    sendSuccess(res, id);
});

export const deleteContent = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'content', id);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        // 1. Delete from related tables
        await connection.query('DELETE FROM sliders WHERE content_id = ?', [id]);
        await connection.query('DELETE FROM media_assets WHERE content_id = ? AND content_type IN ("movie", "web_series")', [id]);
        await connection.query('DELETE FROM content_collection_map WHERE content_id = ?', [id]);
        await connection.query('DELETE FROM content_subcat_map WHERE content_id = ?', [id]);
        await connection.query('DELETE FROM watchlist WHERE content_id = ? AND content_type IN ("movie", "web_series")', [id]);
        await connection.query('DELETE FROM watch_history WHERE content_id = ? AND content_type IN ("movie", "web_series")', [id]);

        // 2. Finally, delete from main table
        await connection.query('DELETE FROM content WHERE id = ?', [id]);

        await connection.commit();
        
        await Promise.all([
            clearCache('admin_content:*'),
            clearCache(`user_content_details:${id}`),
            clearCache('user_home_layout'),
            clearCache('user_row_content:*'),
            clearCache('user_search:*'),
            clearCache('admin_sliders:*'),
            clearCache('user_home_sliders')
        ]);
        sendSuccess(res, null);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
});

// --- Episodes ---

export const createEpisode = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { content_id, title, description, episode_number, season_number, is_active } = req.body;
    const db = await dbConnectionPromise;

    const [[existing]] = await db.query('SELECT 1 FROM episodes WHERE content_id = ? AND episode_number = ? AND season_number = ? LIMIT 1', [content_id, episode_number, season_number || 1]);
    if (existing) throw createError('Episode number already exists for this season', 400);
    
    // Check if content exists and is a web series
    const [[content]] = await db.query('SELECT content_type FROM content WHERE id = ? LIMIT 1', [content_id]);
    if (!content) throw createError('Parent content not found', 404);
    if (content.content_type !== 'web_series') {
        throw createError('Episodes can only be added to a web series', 400);
    }

    const [result] = await db.query('INSERT INTO episodes (content_id, title, description, episode_number, season_number, is_active) VALUES (?, ?, ?, ?, ?, ?)', [content_id, title, description, episode_number, season_number || 1, is_active !== undefined ? is_active : true]);
    
    await clearCache('admin_episodes:*');
    sendSuccess(res, result.insertId);
});

export const getEpisodes = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const { content_id } = req.query;
    const cacheKey = `admin_episodes:content_id=${content_id || 'all'}:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        let query = 'SELECT * FROM episodes';
        const params = [];
        if (content_id) {
            query += ' WHERE content_id = ?';
            params.push(content_id);
        }
        return await getCursorResults(db, query, params, cursor, limit);
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const updateEpisode = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { content_id, title, description, episode_number, season_number, is_active } = req.body;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'episodes', id);

    if (content_id || episode_number || season_number) {
        const [[current]] = await db.query('SELECT content_id, episode_number, season_number FROM episodes WHERE id = ?', [id]);
        const checkContentId = content_id || current.content_id;
        const checkEpisodeNumber = episode_number || current.episode_number;
        const checkSeasonNumber = season_number !== undefined ? season_number : current.season_number;
        const [[existing]] = await db.query('SELECT 1 FROM episodes WHERE content_id = ? AND episode_number = ? AND season_number = ? AND id != ? LIMIT 1', [checkContentId, checkEpisodeNumber, checkSeasonNumber, id]);
        if (existing) throw createError('Episode number already exists for this season', 400);
    }

    // If content_id is being updated, verify it exists and is a web series
    if (content_id) {
        const [[content]] = await db.query('SELECT content_type FROM content WHERE id = ? LIMIT 1', [content_id]);
        if (!content) throw createError('Parent content not found', 404);
        if (content.content_type !== 'web_series') {
            throw createError('Episodes can only be associated with a web series', 400);
        }
    }

    await db.query(
        `UPDATE episodes SET content_id = COALESCE(?, content_id), title = COALESCE(?, title), description = COALESCE(?, description), episode_number = COALESCE(?, episode_number), season_number = COALESCE(?, season_number), is_active = COALESCE(?, is_active) WHERE id = ?`,
        [content_id, title, description, episode_number, season_number, is_active, id]
    );
    
    await clearCache('admin_episodes:*');
    sendSuccess(res, id);
});

export const deleteEpisode = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'episodes', id);
    await db.query('DELETE FROM episodes WHERE id = ?', [id]);
    
    await clearCache('admin_episodes:*');
    sendSuccess(res, null);
});

// --- Media Assets ---

const fetchVimeoVideoData = async (videoId) => {
    if (!videoId) return null;
    return new Promise((resolve) => {
        vimeoClient.request({ method: 'GET', path: `/videos/${videoId}`, query: { fields: 'files' } }, (error, body) => {
            if (error || !body.files || body.files.length === 0) {
                if (error) logger.error('Error fetching video data from Vimeo:', error);
                return resolve(null);
            }
            // Prefer HLS for adaptive streaming
            const hlsFiles = body.files.filter(file => file.quality.toLowerCase() === 'hls');
            resolve(hlsFiles.length > 0 ? hlsFiles[0].link : null);
        });
    });
};

export const createMediaAsset = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { content_id, content_type, video_url, duration_minutes, ui_style } = req.body;
    const db = await dbConnectionPromise;
    
    if (content_type === 'episodes') await validateIdExists(db, 'episodes', content_id, 'Episode not found');
    else await validateIdExists(db, 'content', content_id, 'Content not found');
    
    const [result] = await db.query(
        'INSERT INTO media_assets (content_id, content_type, video_url, duration_minutes, ui_style) VALUES (?, ?, ?, ?, ?)',
        [content_id, content_type, video_url, duration_minutes, ui_style || 'horizontal']
    );
    
    await clearCache('admin_media_assets:*');
    sendSuccess(res, result.insertId);
});

export const getMediaAssetById = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id, content_type } = req.params;

     const validTypes = Object.values(ContentType);

    if (!validTypes.includes(content_type)) {
        throw createError(`Invalid input. Try refreshing the page`, 400);
    }

    const cacheKey = `admin_media_assets:id=${id}:content_type=${content_type}`;

    const assetsWithVimeo = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        
        const [asset] = await db.query(
            'SELECT * FROM media_assets WHERE content_id = ? AND content_type = ?', 
            [id, content_type]
        );
        if (!asset || asset.length === 0) return [];
        
        return await Promise.all(asset.map(async (result) => ({
            ...result,
            vimeo_video_link: await fetchVimeoVideoData(result.video_url)
        })));
    });
    
    sendSuccess(res, assetsWithVimeo);
});

export const updateMediaAsset = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { content_id, content_type, video_url, duration_minutes, ui_style } = req.body;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'media_assets', id);
    await db.query(
        `UPDATE media_assets SET content_id = COALESCE(?, content_id), content_type = COALESCE(?, content_type), video_url = COALESCE(?, video_url), 
        duration_minutes = COALESCE(?, duration_minutes), ui_style = COALESCE(?, ui_style) WHERE id = ?`,
        [content_id, content_type, video_url, duration_minutes, ui_style, id]
    );
    
    await clearCache('admin_media_assets:*');
    sendSuccess(res, id);
});

export const deleteMediaAsset = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'media_assets', id);
    const [[asset]] = await db.query('SELECT video_url FROM media_assets WHERE id = ?', [id]);
    await db.query('DELETE FROM media_assets WHERE id = ?', [id]);

    const deleteFromVimeo = (videoId) => {
        if (!videoId) return Promise.resolve();
        return new Promise((resolve) => {
            vimeoClient.request({ method: 'DELETE', path: `/videos/${videoId}` }, (error) => {
                if (error) logger.error(`Error deleting video ${videoId} from Vimeo:`, error);
                resolve();
            });
        });
    };

    if (asset) await Promise.all([deleteFromVimeo(asset.video_url)]);
    
    await clearCache('admin_media_assets:*');
    sendSuccess(res, null);
});

// --- Plans ---

export const createPlan = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { plan_name, stripe_price_id, monthly_price, max_screens, is_active } = req.body;
    const db = await dbConnectionPromise;

    const [[existingName]] = await db.query('SELECT 1 FROM plans WHERE plan_name = ? LIMIT 1', [plan_name]);
    if (existingName) throw createError('Plan name already exists', 400);

    const [[existingStripe]] = await db.query('SELECT 1 FROM plans WHERE stripe_price_id = ? LIMIT 1', [stripe_price_id]);
    if (existingStripe) throw createError('Stripe price ID already exists', 400);

    const [result] = await db.query('INSERT INTO plans (plan_name, stripe_price_id, monthly_price, max_screens, is_active) VALUES (?, ?, ?, ?, ?)', [plan_name, stripe_price_id, monthly_price, max_screens || 1, is_active !== undefined ? is_active : true]);
    
    await clearCache('admin_plans:*');
    await clearCache('user_active_plans');
    await clearCache('active_plans');
    sendSuccess(res, result.insertId);
});

export const getPlans = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const cacheKey = `admin_plans:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        return await getCursorResults(db, 'SELECT * FROM plans', [], cursor, limit);
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const updatePlan = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { plan_name, stripe_price_id, monthly_price, max_screens, is_active } = req.body;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'plans', id);

    if (plan_name) {
        const [[existingName]] = await db.query('SELECT 1 FROM plans WHERE plan_name = ? AND id != ? LIMIT 1', [plan_name, id]);
        if (existingName) throw createError('Plan name already exists', 400);
    }
    if (stripe_price_id) {
        const [[existingStripe]] = await db.query('SELECT 1 FROM plans WHERE stripe_price_id = ? AND id != ? LIMIT 1', [stripe_price_id, id]);
        if (existingStripe) throw createError('Stripe price ID already exists', 400);
    }

    await db.query(
        `UPDATE plans SET plan_name = COALESCE(?, plan_name), stripe_price_id = COALESCE(?, stripe_price_id), monthly_price = COALESCE(?, monthly_price), 
        max_screens = COALESCE(?, max_screens), is_active = COALESCE(?, is_active) WHERE id = ?`,
        [plan_name, stripe_price_id, monthly_price, max_screens, is_active, id]
    );
    
    await clearCache('admin_plans:*');
    await clearCache('user_active_plans');
    await clearCache('active_plans');
    sendSuccess(res, id);
});

export const deletePlan = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;
    
    await validateIdExists(db, 'plans', id);
    await db.query('DELETE FROM plans WHERE id = ?', [id]);
    
    await clearCache('admin_plans:*');
    await clearCache('user_active_plans');
    await clearCache('active_plans');
    sendSuccess(res, null);
});

// --- Mapping content to sub-cat ---

export const getCategoriesWithSubcategories = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const cacheKey = `admin_categories_subcategories:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        const query = `
            SELECT 
                c.id, 
                c.category_name,
                COALESCE(
                    (SELECT JSON_ARRAYAGG(
                        JSON_OBJECT(
                            'id', sc.id, 
                            'sub_category_name', sc.sub_category_name
                        )
                    ) FROM sub_categories sc WHERE sc.category_id = c.id),
                    JSON_ARRAY()
                ) as sub_categories
            FROM categories c
        `;
        return await getCursorResults(db, query, [], cursor, limit, 'c.id');
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const mapContentSubcat = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { content_id, category_id, subcat_id } = req.body; // subcat_id is an array, category_id is for this group
    const db = await dbConnectionPromise;

    if (!Array.isArray(subcat_id)) {
        throw createError('subcat_id must be an array', 400);
    }

    await validateIdExists(db, 'content', content_id);
    await validateIdExists(db, 'categories', category_id);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        
        for (const sid of subcat_id) {
            // Verify that this sub-category belongs to the provided category_id
            const [[subcat]] = await connection.query(
                'SELECT 1 FROM sub_categories WHERE id = ? AND category_id = ? LIMIT 1',
                [sid, category_id]
            );
            if (!subcat) {
                throw createError(`Sub-category ID ${sid} does not belong to category ID ${category_id}`, 400);
            }

            await connection.query(
                'INSERT INTO content_subcat_map (content_id, category_id, subcat_id) VALUES (?, ?, ?)', 
                [content_id, category_id, sid]
            );
        }
        
        await connection.commit();
        await Promise.all([
            clearCache('admin_content_subcat_map:*'),
            clearCache('user_row_content:*'),
            clearCache('user_categories:*')
        ]);
        sendSuccess(res, null);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
});

export const updateContentSubcat = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { content_id, category_id, subcat_id } = req.body; // subcat_id is an array of IDs to keep
    const db = await dbConnectionPromise;

    if (!Array.isArray(subcat_id)) {
        throw createError('subcat_id must be an array', 400);
    }

    await validateIdExists(db, 'content', content_id);
    await validateIdExists(db, 'categories', category_id);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        
        // 1. Remove all existing mappings for this content
        await connection.query(
            'DELETE FROM content_subcat_map WHERE content_id = ?',
            [content_id]
        );

        // 2. Insert new mappings
        for (const sid of subcat_id) {
            const [[subcat]] = await connection.query(
                'SELECT 1 FROM sub_categories WHERE id = ? AND category_id = ? LIMIT 1',
                [sid, category_id]
            );
            if (!subcat) {
                throw createError(`Sub-category ID ${sid} does not belong to category ID ${category_id}`, 400);
            }

            await connection.query(
                'INSERT INTO content_subcat_map (content_id, category_id, subcat_id) VALUES (?, ?, ?)', 
                [content_id, category_id, sid]
            );
        }
        
        await connection.commit();
        await Promise.all([
            clearCache('admin_content_subcat_map:*'),
            clearCache('user_row_content:*'),
            clearCache('user_categories:*')
        ]);
        sendSuccess(res, null);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
});

export const getContentSubcatMaps = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params; // content_id
    const cacheKey = `admin_content_subcat_map:content_id=${id}`;

    const maps = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        await validateIdExists(db, 'content', id);
        
        const [maps] = await db.query(`
            SELECT 
                m.category_id, 
                m.subcat_id
            FROM content_subcat_map m 
            WHERE m.content_id = ?`, 
            [id]
        );
        return maps;
    });

    sendSuccess(res, maps);
});

// --- Mapping content to collection ---

export const mapContentCollection = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { content_id, collection_id } = req.body; 
    const db = await dbConnectionPromise;

    if (!Array.isArray(collection_id)) throw createError('collection_id must be an array', 400);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        for (const colId of collection_id) {
            // Get the current max sort_order for this specific collection
            const [[maxRow]] = await connection.query(
                'SELECT MAX(sort_order) as maxOrder FROM content_collection_map WHERE collection_id = ?',
                [colId]
            );

            const nextOrder = (maxRow?.maxOrder || 0) + 1000.0;

            await connection.query(
                'INSERT INTO content_collection_map (content_id, collection_id, sort_order) VALUES (?, ?, ?) ' +
                'ON DUPLICATE KEY UPDATE sort_order = sort_order', // Don't change if exists
                [content_id, colId, nextOrder]
            );
        }

        await connection.commit();
        await Promise.all([
            clearCache('admin_content_collection_map:*'),
            clearCache('user_row_content:*')
        ]);
        sendSuccess(res, null);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
});

export const updateContentOrder = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    // prev_order and next_order come from the UI based on where the item was dropped
    const { content_id, collection_id, prev_order, next_order } = req.body;
    const db = await dbConnectionPromise;

    let newSortOrder;

    if (prev_order !== undefined && next_order !== undefined) {
        // Dropped between two items
        newSortOrder = (prev_order + next_order) / 2;
    } else if (prev_order !== undefined) {
        // Dropped at the very end
        newSortOrder = prev_order + 1000.0;
    } else if (next_order !== undefined) {
        // Dropped at the very beginning
        newSortOrder = next_order / 2;
    } else {
        newSortOrder = 1000.0; // Fallback for first item
    }

    await db.query(
        'UPDATE content_collection_map SET sort_order = ? WHERE content_id = ? AND collection_id = ?',
        [newSortOrder, content_id, collection_id]
    );

    await Promise.all([
        clearCache('admin_content_collection_map:*'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, { sort_order: newSortOrder });
});

export const updateContentCollection = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { content_id, collection_id } = req.body; // collection_ids is the new array
    const db = await dbConnectionPromise;

    if (!Array.isArray(collection_id)) {
        throw createError('collection_ids must be an array', 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        // 1. Remove content from collections NOT in the new array
        if (collection_id.length > 0) {
            await connection.query(
                'DELETE FROM content_collection_map WHERE content_id = ?',
                [content_id]
            );
        } else {
            // If the array is empty, remove from all collections
            await connection.query(
                'DELETE FROM content_collection_map WHERE content_id = ?',
                [content_id]
            );
        }

        // 2. Loop through the new IDs to add/update
        for (const colId of collection_id) {
            // Check if the mapping already exists to avoid resetting the sort_order
            const [[existing]] = await connection.query(
                'SELECT sort_order FROM content_collection_map WHERE content_id = ? AND collection_id = ?',
                [content_id, colId]
            );

            if (!existing) {
                // Mapping doesn't exist, calculate the next sort_order at the end of the collection
                const [[maxRow]] = await connection.query(
                    'SELECT MAX(sort_order) as maxOrder FROM content_collection_map WHERE collection_id = ?',
                    [colId]
                );

                const nextOrder = (maxRow?.maxOrder || 0) + 1000.0;

                await connection.query(
                    'INSERT INTO content_collection_map (content_id, collection_id, sort_order) VALUES (?, ?, ?)',
                    [content_id, colId, nextOrder]
                );
            }
            // If existing, we do nothing to preserve the admin's custom sort_order
        }

        await connection.commit();
        await Promise.all([
            clearCache('admin_content_collection_map:*'),
            clearCache('user_row_content:*')
        ]);
        sendSuccess(res, null);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
});

export const getContentCollectionMaps = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    // 1. Get pagination params (default limit is usually 10)
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const { id } = req.params; // collection_id
    const cacheKey = `admin_content_collection_map:collection_id=${id || 'all'}:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;

        // 2. Build the query - IMPORTANT: We must order by sort_order AND content_id
        // This "tie-breaker" prevents skipping records with the same sort_order.
        let query = `
            SELECT m.*, c.title as content_title, col.collection_name 
            FROM content_collection_map m 
            JOIN content c ON m.content_id = c.id 
            JOIN collections col ON m.collection_id = col.id
        `;
        const params = [];
        
        if (id) {
            query += ' WHERE m.collection_id = ?';
            params.push(id);
        }
        
        /**
         * 3. The Fix: Pass the primary key as a second sort column.
         * If your 'getCursorResults' only accepts one string, ensure it 
         * handles the 'm.sort_order' properly without cutting off the last item.
         */
        const { result, nextCursor, hasMore } = await getCursorResults(
            db, 
            query, 
            params, 
            cursor, 
            limit, 
            'm.sort_order' 
        );

        // 4. Calculate the NEXT sort order for a NEW item addition
        // Fixed the logic to be scoped ONLY to this collection
        const [[maxRow]] = await db.query(
            `SELECT MAX(sort_order) as maxSortOrder 
             FROM content_collection_map 
             ${id ? 'WHERE collection_id = ?' : ''}`,
            id ? [id] : []
        );

        const maxVal = maxRow?.maxSortOrder ? parseFloat(maxRow.maxSortOrder) : 0;

        return { result, nextCursor, hasMore, maxVal };
    });

    // 5. Send Response
    sendCursorPaginatedResponse(res, data.result, { 
        nextCursor: data.nextCursor, 
        hasMore: data.hasMore,
        // If max is 3000, nextSortOrder will be 4000
        nextSortOrder: data.maxVal + 1000.0 
    });
});

// --- Homepage Layout ---

export const createHomepageLayout = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { row_title, content_source, source_id, aspect_ratio, is_active } = req.body;
    const db = await dbConnectionPromise;

    const [[existingTitle]] = await db.query('SELECT 1 FROM homepage_layout WHERE row_title = ? LIMIT 1', [row_title]);
    if (existingTitle) throw createError('Row title already exists', 400);

    const [[existingSource]] = await db.query('SELECT 1 FROM homepage_layout WHERE content_source = ? AND source_id = ? LIMIT 1', [content_source, source_id]);
    if (existingSource) throw createError('This content source is already used in the layout', 400);

    // Validate source_id based on content_source
    const sourceMap = {
        collection: { table: 'collections', message: 'Collection not found' },
        category: { table: 'categories', message: 'Category not found' }
        // 'sub-category': { table: 'sub_categories', message: 'Sub-category not found' }
    };

    if (sourceMap[content_source]) {
        const { table, message } = sourceMap[content_source];
        await validateIdExists(db, table, source_id, message);
    }
    
    // Get max position
    const [[{ maxPosition }]] = await db.query(
        'SELECT MAX(position) as maxPosition FROM homepage_layout'
    );

    const newPosition = maxPosition ? maxPosition + 1000 : 1000;

    const [result] = await db.query(
        `INSERT INTO homepage_layout 
        (row_title, content_source, source_id, aspect_ratio, position, is_active) 
        VALUES (?, ?, ?, ?, ?, ?)`,
        [
            row_title,
            content_source,
            source_id,
            aspect_ratio || '9:16',
            newPosition,
            is_active !== undefined ? is_active : true
        ]
    );

    await Promise.all([
        clearCache('admin_homepage_layout:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, result.insertId);
});

export const getHomepageLayouts = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const cacheKey = `admin_homepage_layout:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        const { result, nextCursor, hasMore } = await getCursorResults(db, 'SELECT * FROM homepage_layout', [], cursor, limit, 'position');
        const [[{ maxPosition }]] = await db.query('SELECT MAX(position) as maxPosition FROM homepage_layout');
        return { result, nextCursor, hasMore, maxPosition };
    });

    sendCursorPaginatedResponse(res, data.result, {
        nextCursor: data.nextCursor,
        hasMore: data.hasMore,
        nextPosition: (data.maxPosition || 0) + 1000
    });
});

export const updateHomepageLayout = asyncHandler(async (req, res) => {
    handleValidationErrors(req);

    const { id } = req.params;
    const {
        row_title,
        content_source,
        source_id,
        aspect_ratio,
        is_active
    } = req.body;

    const db = await dbConnectionPromise;

    await validateIdExists(db, 'homepage_layout', id);

    if (row_title) {
        const [[existingTitle]] = await db.query('SELECT 1 FROM homepage_layout WHERE row_title = ? AND id != ? LIMIT 1', [row_title, id]);
        if (existingTitle) throw createError('Row title already exists', 400);
    }

    if (content_source || source_id) {
        const [[current]] = await db.query('SELECT content_source, source_id FROM homepage_layout WHERE id = ?', [id]);
        const checkSource = content_source || current.content_source;
        const checkSourceId = source_id || current.source_id;
        const [[existingSource]] = await db.query('SELECT 1 FROM homepage_layout WHERE content_source = ? AND source_id = ? AND id != ? LIMIT 1', [checkSource, checkSourceId, id]);
        if (existingSource) throw createError('This content source is already used in the layout', 400);
    }

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        // Validate source if provided
        if (content_source && source_id) {
            if (content_source === 'collection') {
                await validateIdExists(connection, 'collections', source_id, 'Collection not found');
            } 
            else if (content_source === 'category' || content_source === 'sub-category') {
                await validateIdExists(connection, 'sub_categories', source_id,
                'Sub-category not found');
            }
            // const sourceMap = {
            //     collection: { table: 'collections', message: 'Collection not found' },
            //     category: { table: 'categories', message: 'Category not found' },
            //     'sub-category': { table: 'sub_categories', message: 'Sub-category not found' }
            // };

            // if (sourceMap[content_source]) {
            //     const { table, message } = sourceMap[content_source];
            //     await validateIdExists(connection, table, source_id, message);
            // }
        }

        // Update ONLY required fields
        await connection.query(
            `UPDATE homepage_layout SET 
                row_title = COALESCE(?, row_title), 
                content_source = COALESCE(?, content_source), 
                source_id = COALESCE(?, source_id), 
                aspect_ratio = COALESCE(?, aspect_ratio), 
                is_active = COALESCE(?, is_active)
            WHERE id = ?`,
            [row_title, content_source, source_id, aspect_ratio, is_active, id]
        );

        await connection.commit();

        await Promise.all([
            clearCache('admin_homepage_layout:*'),
            clearCache('user_home_layout'),
            clearCache('user_row_content:*')
        ]);
        sendSuccess(res, id);

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
});

export const deleteHomepageLayout = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'homepage_layout', id);
    await db.query('DELETE FROM homepage_layout WHERE id = ?', [id]);

    await Promise.all([
        clearCache('admin_homepage_layout:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, null);
});

export const updateHomepageLayoutPositions = asyncHandler(async (req, res) => {
    handleValidationErrors(req);

    const { id, prev_position, next_position } = req.body;
    const db = await dbConnectionPromise;

    let newPosition;

    if (prev_position !== undefined && next_position !== undefined) {
        newPosition = (prev_position + next_position) / 2;
    } else if (prev_position !== undefined) {
        newPosition = prev_position + 1000.0;
    } else if (next_position !== undefined) {
        newPosition = next_position / 2;
    } else {
        newPosition = 1000.0;
    }

    await db.query(
        `UPDATE homepage_layout 
         SET position = ? 
         WHERE id = ?`,
        [newPosition, id]
    );

    await Promise.all([
        clearCache('admin_homepage_layout:*'),
        clearCache('user_home_layout'),
        clearCache('user_row_content:*')
    ]);
    sendSuccess(res, { position: newPosition });
});

// --- Sliders ---

export const createSlider = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { content_id, position, is_active } = req.body;
    const db = await dbConnectionPromise;

    const [[existing]] = await db.query('SELECT 1 FROM sliders WHERE content_id = ? LIMIT 1', [content_id]);
    if (existing) throw createError('This content is already featured in a slider', 400);

    const [[existingPos]] = await db.query('SELECT 1 FROM sliders WHERE position = ? LIMIT 1', [position]);
    if (existingPos) throw createError('This slider position is already taken', 400);

    await validateIdExists(db, 'content', content_id, 'Content not found');

    const [result] = await db.query(
        'INSERT INTO sliders (content_id, position, is_active) VALUES (?, ?, ?)',
        [content_id, position || 0, is_active !== undefined ? is_active : true]
    );

    await Promise.all([
        clearCache('admin_sliders:*'),
        clearCache('user_home_sliders')
    ]);
    sendSuccess(res, result.insertId);
});

export const getSliders = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const cacheKey = `admin_sliders:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;
        const query = `
            SELECT s.id, s.content_id, s.position, s.is_active, c.title as content_title
            FROM sliders s
            JOIN content c ON s.content_id = c.id
        `;
        const { result, nextCursor, hasMore } = await getCursorResults(db, query, [], cursor, limit, 's.position');
        const [[{ maxPosition }]] = await db.query('SELECT MAX(position) as maxPosition FROM sliders');
        return { result, nextCursor, hasMore, maxPosition };
    });

    sendCursorPaginatedResponse(res, data.result, { 
        nextCursor: data.nextCursor, 
        hasMore: data.hasMore, 
        nextPosition: (data.maxPosition || 0) + 1 
    });
});

export const updateSlider = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const { content_id, position, is_active } = req.body;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'sliders', id);
    if (content_id) {
        await validateIdExists(db, 'content', content_id, 'Content not found');
        const [[existing]] = await db.query('SELECT 1 FROM sliders WHERE content_id = ? AND id != ? LIMIT 1', [content_id, id]);
        if (existing) throw createError('This content is already featured in a slider', 400);
    }

    if (position !== undefined) {
        const [[existingPos]] = await db.query('SELECT 1 FROM sliders WHERE position = ? AND id != ? LIMIT 1', [position, id]);
        if (existingPos) throw createError('This slider position is already taken', 400);
    }
await db.query(
    `UPDATE sliders SET 
        content_id = COALESCE(?, content_id), 
        position = COALESCE(?, position), 
        is_active = COALESCE(?, is_active) 
    WHERE id = ?`,
    [content_id, position, is_active, id]
);

await Promise.all([
    clearCache('admin_sliders:*'),
    clearCache('user_home_sliders')
]);
sendSuccess(res, id);
});

export const deleteSlider = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { id } = req.params;
    const db = await dbConnectionPromise;

    await validateIdExists(db, 'sliders', id);
    await db.query('DELETE FROM sliders WHERE id = ?', [id]);

    await Promise.all([
        clearCache('admin_sliders:*'),
        clearCache('user_home_sliders')
    ]);
    sendSuccess(res, null, 'Slider deleted successfully');
});

export const updateSliderPositions = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { positions } = req.body; // Expecting [{id: 1, position: 2}, {id: 2, position: 1}]
    const db = await dbConnectionPromise;
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        // STEP 1: Move all target sliders to a temporary negative position
        // This "clears" the unique slots 1, 2, 3...
        for (const pos of positions) {
            await connection.query(
                'UPDATE sliders SET position = position * -1 - 100 WHERE id = ?', 
                [pos.id]
            );
        }

        // STEP 2: Assign the final new positions
        for (const pos of positions) {
            await connection.query(
                'UPDATE sliders SET position = ? WHERE id = ?', 
                [pos.position, pos.id]
            );
        }

        await connection.commit();
        
        // CRITICAL: Clear Redis cache so the frontend sees the new order immediately
        await Promise.all([
            clearCache('admin_sliders:*'),
            clearCache('user_home_sliders')
        ]);
        
        sendSuccess(res, "Slider positions updated successfully");
    } catch (error) {
        await connection.rollback();
        logger.error("Slider Position Update Failed:", error);
        throw error;
    } finally {
        connection.release();
    }
});


// --------- USERS CRUD ------

/**
 * Fetch all users with their active subscription details
 */
export const getUsers = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { limit, cursor } = getCursorPaginationParams(req.query);
    const cacheKey = `admin_users:limit=${limit}:cursor=${cursor || 'none'}`;

    const data = await getOrSetCache(cacheKey, async () => {
        const db = await dbConnectionPromise;

        // We join with a subquery to get only the LATEST active subscription per user
        const query = `
            SELECT 
                u.id, 
                u.email, 
                s.status as subscription_status,
                p.plan_name,
                s.current_period_end as expires_on
            FROM users u
            LEFT JOIN (
                SELECT user_id, plan_id, status, current_period_end,
                       ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY current_period_end DESC) as rn
                FROM user_subscriptions
                WHERE status IN ('active', 'trialing')
            ) s ON u.id = s.user_id AND s.rn = 1
            LEFT JOIN plans p ON s.plan_id = p.id
        `;
        
        // Using u.id (UID string) as the cursor field
        const { result, nextCursor, hasMore } = await getCursorResults(db, query, [], cursor, limit, 'u.id');
        
        // Transform to match "subscription_details" requested format if needed, 
        // but the flat structure is usually better for tables.
        const formattedResult = result.map(user => ({
            id: user.id,
            email: user.email,
            plan_name: user.plan_name || 'No Active Plan',
            expires_on: user.expires_on || null,
            subscription_details: {
                status: user.subscription_status || 'none',
                is_active: !!user.plan_name
            }
        }));

        return { result: formattedResult, nextCursor, hasMore };
    });

    sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});
