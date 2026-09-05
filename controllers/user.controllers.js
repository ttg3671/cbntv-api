import dbConnectionPromise from "../config/db.js";
import { getOrSetCache } from "../utils/cache.js";
import { asyncHandler, sendSuccess, getCursorPaginationParams, getCursorResults, sendCursorPaginatedResponse } from '../utils/paginationHelper.js';
import { createError, handleValidationErrors } from "../utils/validationHelper.js";
import { Vimeo } from '@vimeo/vimeo';
import { IDENTIFIER } from "../config/env.js";
import logger from "../libs/logger.js";

const vimeoClient = new Vimeo(null, null, IDENTIFIER);

const fetchVimeoVideoData = async (videoId) => {
  if (!videoId) return null;
  return new Promise((resolve) => {
    vimeoClient.request({
      method: 'GET',
      path: `/videos/${videoId}`,
      query: {
        fields: 'files,duration'
      }
    }, function (error, body) {
      if (error) {
        logger.error('Error fetching video data from Vimeo:', error);
        return resolve({
          isSuccess: false,
          data: { id: videoId, files: [], duration: "" }
        });
      }

      if (!body || !body.files || body.files.length === 0) {
        return resolve({
          isSuccess: true,
          data: { id: videoId, files: [], duration: "" }
        });
      }
      const videoFiles = [];
      const qualitiesSet = new Set();

      body.files.forEach(file => {
        const rendition = file.rendition;
        if (rendition === "adaptive") {
          // Rename 'hls' to 'auto' and skip original 'auto' and 'hs'
          videoFiles.push({ quality: 'auto', link: file.link });
          qualitiesSet.add('auto');
        } else {
          videoFiles.push({
            quality: rendition,
            link: file.link
          });
          if (rendition) qualitiesSet.add(rendition);
        }
      });

      resolve({
        isSuccess: true,
        data: {
          files: videoFiles,
          qualities: Array.from(qualitiesSet),
          duration: body?.duration
        }
      });
    });
  });
};

/**
 * Fetch all active plans with specific fields
 */
export const getPlans = asyncHandler(async (req, res) => {
  const cacheKey = "user_active_plans";

  const plans = await getOrSetCache(cacheKey, async () => {
    logger.info(`Setting cache for key: ${cacheKey}`);
    const db = await dbConnectionPromise;
    const [rows] = await db.query(
      "SELECT id, plan_name, monthly_price, max_screens FROM plans WHERE is_active = 1"
    );
    return rows;
  }, 3600); // Cache for 1 hour

  return sendSuccess(res, { plans });
});

/**
 * Fetch categories and their related sub-categories with Cursor Pagination
 */
export const getCategories = asyncHandler(async (req, res) => {
  const { limit, cursor } = getCursorPaginationParams(req.query);
  const cacheKey = `user_categories:limit=${limit}:cursor=${cursor || 'none'}`;

  const data = await getOrSetCache(cacheKey, async () => {
    logger.info(`Setting cache for key: ${cacheKey}`);
    const db = await dbConnectionPromise;
    const query = `
      SELECT 
        c.id, 
        c.category_name,
        (
          SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', sc.id, 
              'sub_category_name', sc.sub_category_name
            )
          )
          FROM sub_categories sc
          WHERE sc.category_id = c.id
        ) as sub_categories
      FROM categories c
    `;
    return await getCursorResults(db, query, [], cursor, limit, 'c.id');
  }, 3600);

  return sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

/**
 * Fetch top big banners (Banners/Sliders)
 * Limit 5-7
 */
export const getSliders = asyncHandler(async (req, res) => {
  const cacheKey = "user_home_sliders";

  const sliders = await getOrSetCache(cacheKey, async () => {
    // logger.info(`Setting cache for key: ${cacheKey}`);
    const db = await dbConnectionPromise;
    const [rows] = await db.query(`
      SELECT 
        s.position, 
        c.id, 
        c.title, 
        c.description, 
        c.backdrop_url,
        c.content_type, 
        c.rating,
        c.release_date,
        (
          SELECT JSON_ARRAYAGG(sc.sub_category_name)
          FROM content_subcat_map csm
          JOIN sub_categories sc ON csm.subcat_id = sc.id
          WHERE csm.content_id = c.id
        ) as sub_categories
      FROM sliders s
      JOIN content c ON s.content_id = c.id
      WHERE s.is_active = 1 AND c.is_active = 1
      ORDER BY s.position ASC
      LIMIT 7
    `);
    // console.log(rows);
    return rows;
  }, 1800);

  // console.log(sliders)

  return sendSuccess(res, sliders);
});

/**
 * Fetch Homepage Layout rows structure
 */
export const getHomepageLayout = asyncHandler(async (req, res) => {
  const cacheKey = "user_home_layout";

  const layout = await getOrSetCache(cacheKey, async () => {
    logger.info(`Setting cache for key: ${cacheKey}`);
    const db = await dbConnectionPromise;
    const [rows] = await db.query(`
      SELECT id, row_title, content_source, source_id, aspect_ratio
      FROM homepage_layout
      WHERE is_active = 1
      ORDER BY position ASC
    `);
    return rows;
  }, 1800);

  return sendSuccess(res, layout);
});

/**
 * Fetch actual movies/shows for a specific row with Cursor Pagination
 */
export const getRowContent = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { id } = req.params; // homepage_layout.id
  const { limit, cursor } = getCursorPaginationParams(req.query);
  const cacheKey = `user_row_content:${id}:limit=${limit}:cursor=${cursor || 'none'}`;

  const data = await getOrSetCache(cacheKey, async () => {
    logger.info(`Setting cache for key: ${cacheKey}`);
    const db = await dbConnectionPromise;

    // Get row details first
    const [[row]] = await db.query(
      "SELECT content_source, source_id FROM homepage_layout WHERE id = ? AND is_active = 1",
      [id]
    );

    if (!row) throw createError("Row not found", 404);

    let query = "";
    let idField = "id";

    if (row.content_source === 'collection') {
      query = `
        SELECT c.id, c.title, c.description, c.thumbnail_url, c.content_type, c.rating, m.sort_order
        FROM content_collection_map m
        JOIN content c ON m.content_id = c.id
        WHERE m.collection_id = ? AND c.is_active = 1
      `;
      idField = "m.sort_order";
      return await getCursorResults(db, query, [row.source_id], cursor, limit, idField);
    } else if (row.content_source === 'category') {
      // Fetch sub-categories belonging to this category
      query = `
        SELECT id, sub_category_name as title 
        FROM sub_categories 
        WHERE category_id = ?
      `;
      idField = "id";
      return await getCursorResults(db, query, [row.source_id], cursor, limit, idField);
    } else {
      // sub-category
      query = `
        SELECT c.id, c.title, c.thumbnail_url, c.content_type, c.rating
        FROM content_subcat_map m
        JOIN content c ON m.content_id = c.id
        WHERE m.subcat_id = ? AND c.is_active = 1
      `;
      idField = "c.id";
      return await getCursorResults(db, query, [row.source_id], cursor, limit, idField);
    }
  }, 1800);

  return sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

/**
 * Fetch Content Details (Movie or Web Series)
 */
export const getContentDetails = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { id } = req.params;
  const { limit, cursor } = getCursorPaginationParams(req.query);
  const season = req.query.season;
  
  // Include season in cache key
  const cacheKey = `user_content_details:${id}:s=${season || 'default'}:limit=${limit}:cursor=${cursor || 'none'}`;

  const data = await getOrSetCache(cacheKey, async () => {
    const db = await dbConnectionPromise;

    const [[content]] = await db.query(
      "SELECT id, title, description, backdrop_url, content_type, rating, release_date FROM content WHERE id = ? AND is_active = 1",
      [id]
    );

    if (!content) return null;

    const [categories] = await db.query(`
      SELECT sc.sub_category_name as name
      FROM content_subcat_map m
      JOIN sub_categories sc ON m.subcat_id = sc.id
      WHERE m.content_id = ?
    `, [id]);

    const categoryNames = categories.map(c => c.name);

    let episodes = null;
    let seasons = [];

    if (content.content_type === 'web_series') {
      // 1. Fetch available seasons
      const [seasonRows] = await db.query(
        "SELECT DISTINCT season_number FROM episodes WHERE content_id = ? AND is_active = 1 ORDER BY season_number ASC",
        [id]
      );
      seasons = seasonRows.map(s => s.season_number);

      // 2. Determine which season to fetch episodes for
      const targetSeason = season ? parseInt(season) : (seasons.length > 0 ? seasons[0] : 1);

      // 3. Fetch paginated episodes for that specific season
      const epQuery = "SELECT episodes.id, episodes.title, episodes.description, episodes.episode_number, episodes.season_number, media_assets.duration_minutes FROM episodes INNER JOIN media_assets ON media_assets.content_id = episodes.id WHERE episodes.content_id = ? AND episodes.season_number = ? AND episodes.is_active = 1";
      episodes = await getCursorResults(db, epQuery, [id, targetSeason], cursor, limit, 'episode_number');
    }

    return {
      ...content,
      seasons: content.content_type === 'web_series' ? seasons : [],
      episodes: content.content_type === 'web_series' ? episodes : [],
      categories: categoryNames
    };
  }, 3600);

  if (!data) throw createError("Content not found", 404);

  return sendSuccess(res, data);
});

/**
 * Fetch Video URLs for a specific content asset or episode
 */
export const getVideoUrls = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { id, content_id, content_type } = req.query;

  const db = await dbConnectionPromise;
  let query = "";
  let params = [];
  let next_episode_id = null;

  if (content_type === 'web_series') {
    if (!content_id) throw createError("failed to fetch web series. Try again...", 400);

    // Fetch current episode video
    query = `
      SELECT ma.video_url 
      FROM media_assets ma 
      JOIN episodes e ON ma.content_id = e.id 
      WHERE e.id = ? AND e.content_id = ?
    `;
    params = [parseInt(id, 10), parseInt(content_id, 10)];

    // Fetch the NEXT episode ID
    const [[currentEp]] = await db.query(
      "SELECT episode_number, season_number FROM episodes WHERE id = ?", 
      [parseInt(id, 10)]
    );
    if (currentEp) {
      const [[nextEp]] = await db.query(`
        SELECT id 
        FROM episodes 
        WHERE content_id = ? 
          AND is_active = 1 
          AND (season_number > ? OR (season_number = ? AND episode_number > ?))
        ORDER BY season_number ASC, episode_number ASC
        LIMIT 1
      `, [parseInt(content_id, 10), currentEp.season_number, currentEp.season_number, currentEp.episode_number]);
      
      next_episode_id = nextEp ? nextEp.id : null;
    }

  } else {
    // For movies
      query = "SELECT video_url FROM media_assets WHERE content_id = ? AND content_type = 'movie' LIMIT 1";
      params = [parseInt(content_id, 10)];
  }

  const [[asset]] = await db.query(query, params);
  // console.log(asset);
  if (!asset) {
    return sendSuccess(res, {
      vimeo_data: [],
      next_episode_id: []
    });
  }

  // Fetch playable Vimeo data for the current video
  const vimeoData = await fetchVimeoVideoData(asset.video_url);

  // return sendSuccess(res, {
  //   vimeo_data: vimeoData?.isSuccess ? vimeoData.data : [],
  //   next_episode_id: content_type === 'web_series' ? next_episode_id : []
  // });
  return sendSuccess(res, {
    // vimeo_data: vimeoData?.isSuccess ? vimeoData.data : [],
    vimeo_data: "https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.mp4/.m3u8",
    next_episode_id: content_type === 'web_series' ? next_episode_id : []
  });
});

/**
 * Search Content by Title
 */
export const searchContent = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { q } = req.query;
  const { limit, cursor } = getCursorPaginationParams(req.query);
  const cacheKey = `user_search:${q.toLowerCase().trim()}:limit=${limit}:cursor=${cursor || 'none'}`;

  const data = await getOrSetCache(cacheKey, async () => {
    const db = await dbConnectionPromise;
    const query = `
      SELECT id, title, thumbnail_url, backdrop_url, content_type, rating
      FROM content
      WHERE title LIKE ? AND is_active = 1
    `;
    return await getCursorResults(db, query, [`%${q}%`], cursor, limit);
  }, 1800);

  return sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

/**
 * Fetch Recommended Content based on shared sub-categories
 */
export const getRecommendedContent = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { id } = req.params;
  const { limit, cursor } = getCursorPaginationParams(req.query);
  const cacheKey = `user_recommended:${id}:limit=${limit}:cursor=${cursor || 'none'}`;

  const data = await getOrSetCache(cacheKey, async () => {
    const db = await dbConnectionPromise;
    
    // Find content that shares at least one sub-category with the given ID
    const query = `
      SELECT DISTINCT c.id, c.title, c.thumbnail_url, c.backdrop_url, c.content_type, c.rating
      FROM content c
      JOIN content_subcat_map csm ON c.id = csm.content_id
      WHERE csm.subcat_id IN (
        SELECT subcat_id FROM content_subcat_map WHERE content_id = ?
      )
      AND c.id != ?
      AND c.is_active = 1
    `;
    
    return await getCursorResults(db, query, [id, id], cursor, limit);
  }, 1800);

  return sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});
