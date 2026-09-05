import { body, param, query } from 'express-validator';
import { ContentType, AspectRatio, VideoUIStyle } from '../utils/enums.js';

const contentTypes = Object.values(ContentType);

const safeStringRegex = /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑüÜ\s&?,.:'¿¡!()\-\s]+$/;

const nameValidation = (fieldLabel = 'Name', fieldName = 'name') =>
  body(fieldName)
    .trim()
    .notEmpty()
    .withMessage(`${fieldLabel} is required`)
    .isLength({ min: 2, max: 100 })
    .withMessage(`${fieldLabel} must be between 2 and 100 characters`)
    .matches(safeStringRegex)
    .withMessage(`${fieldLabel} contains invalid characters (only letters, numbers, spaces, &, and single quotes are allowed)`);

const titleValidation = (fieldLabel = 'Title') =>
  body('title')
    .trim()
    .notEmpty()
    .withMessage(`${fieldLabel} is required`)
    .isLength({ min: 2, max: 100 })
    .withMessage(`${fieldLabel} must be between 2 and 100 characters`)
    .matches(safeStringRegex)
    .withMessage(`${fieldLabel} contains invalid characters (only letters, numbers, spaces, &, and single quotes are allowed)`);

// --- Pagination ---
export const paginationValidator = [
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
    query('cursor').optional().isInt().withMessage('Cursor must be an integer'),
];

// --- Categories ---
export const categoryValidator = [
    nameValidation('Category name', 'category_name')
];

// --- Sub-Categories ---
export const subCategoryValidator = [
    body('category_id').notEmpty().withMessage('Category ID is required').isInt(),
    nameValidation('Sub-category name', 'sub_category_name'),
];

// --- Collections ---
export const collectionValidator = [
    nameValidation('Collection name', 'collection_name'),
    nameValidation('Slug', 'slug'),
];

// --- Content ---
export const contentValidator = [
    titleValidation('title'),
    body('description').optional().trim().isString(),
    body('thumbnail_url').notEmpty().withMessage('Thumbnail URL is required').isString().isLength({ max: 100 }),
    body('backdrop_url').notEmpty().withMessage('Backdrop URL is required').isString().isLength({ max: 100 }),
    body('content_type').notEmpty().withMessage('Content type is required').isIn(['movie', 'web_series']),
    body('rating').optional().isFloat({ min: 0, max: 10 }).withMessage('Rating must be a decimal between 0 and 10'),
    body('release_date').notEmpty().withMessage('Release year is required').isInt({ min: 1901, max: 2155 }).withMessage('Release date must be a valid year (1901-2155)'),
    body('is_active').optional().isBoolean().withMessage('is_active must be a boolean'),
];

// --- Episodes ---
export const episodeValidator = [
    body('content_id').isInt({ gt: 0 }).withMessage('Content ID is required'),
    body('title').optional().isString(),
    body('description').optional().trim().isString(),
    body('episode_number').notEmpty().withMessage('Episode number is required').isInt(),
    body('season_number').optional().isInt(),
    body('is_active').optional().isBoolean().withMessage('is_active must be a boolean'),
];

// --- Media Assets ---
export const mediaAssetValidator = [
    body('content_id').isInt({ gt: 0 }).withMessage('Content ID is required'),
    body('content_type').notEmpty().withMessage('Content type is required').isIn(contentTypes),
    body('video_url').notEmpty().withMessage('Video URL is required').isString().isLength({ max: 10 }),
    body('duration_minutes').optional().isInt(),
    body('ui_style').optional().isIn(Object.values(VideoUIStyle)).withMessage('Invalid UI style'),
];

// --- Plans ---
export const planValidator = [
    body('plan_name').notEmpty().withMessage('Plan name is required').isString().isLength({ max: 50 }),
    body('stripe_price_id')
        .notEmpty().withMessage('Stripe Price ID is required')
        .isString()
        .isLength({ max: 50 })
        .matches(/^price_/)
        .withMessage('Stripe Price ID must start with "price_"'),
    body('monthly_price').notEmpty().withMessage('Monthly price is required').isDecimal(),
    body('max_screens').optional().isInt(),
    body('is_active').optional().isBoolean(),
];

// --- Mappings ---
export const contentSubcatMapValidator = [
    body('content_id').isInt({ gt: 0 }).withMessage('Content ID is required'),
    body('category_id').isInt({ gt: 0 }).withMessage('Category ID is required'),
    body('subcat_id').custom((value) => {
        if (Array.isArray(value)) {
            return value.every(id => Number.isInteger(id) && id > 0);
        }
        return Number.isInteger(value) && value > 0;
    }).withMessage('Sub-category ID(s) must be integer(s) > 0'),
];

export const contentCollectionMapValidator = [
    body('content_id').isInt({ gt: 0 }).withMessage('Content ID is required'),
    body('collection_id').custom((value) => {
        if (Array.isArray(value)) {
            return value.every(id => Number.isInteger(id) && id > 0);
        }
        return Number.isInteger(value) && value > 0;
    }).withMessage('Collection ID(s) must be integer(s) > 0'),
];

export const updateContentOrderValidator = [
    body('content_id').isInt({ gt: 0 }).withMessage('Content ID is required'),                         
    body('collection_id').isInt({ gt: 0 }).withMessage('Collection ID is required'),                   
    body('prev_order').optional().isFloat().withMessage('Previous order must be a number'),            
    body('next_order').optional().isFloat().withMessage('Next order must be a number'),
];

// --- Common ID validator ---
export const idParamValidator = [
    param('id').isInt({ gt: 0 }).withMessage('Invalid ID format'),
];

// --- Sliders ---
export const sliderValidator = [
    body('content_id').notEmpty().withMessage('Content ID is required').isInt({ gt: 0 }),
    body('position').optional().isInt({ min: 0 }).withMessage('Position must be a non-negative integer'),
    body('is_active').optional().isBoolean().withMessage('is_active must be a boolean'),
];

export const updateSliderPositionsValidator = [
    body('positions').isArray().withMessage('Positions must be an array'),
    body('positions.*.id').notEmpty().withMessage('ID is required').isInt({ gt: 0 }),
    body('positions.*.position').notEmpty().withMessage('Position is required').isInt({ min: 0 }),
];

// --- Homepage Layout ---
export const homepageLayoutValidator = [
    body('row_title').notEmpty().withMessage('Row title is required').isString().isLength({ max: 255 }),
    body('content_source').notEmpty().withMessage('Content source is required').isIn(['collection', 'category', 'sub-category']),
    body('source_id').notEmpty().withMessage('Source ID is required').isInt({ gt: 0 }),
    body('aspect_ratio').optional().isIn(Object.values(AspectRatio)).withMessage('Invalid aspect ratio'),
    body('is_active').optional().isBoolean().withMessage('is_active must be a boolean'),
];

export const updateHomepageLayoutPositionsValidator = [
    body('id').isInt({ gt: 0 }).withMessage('Content ID is required'),                         
    body('prev_position').isFloat().withMessage('Previous position must be a number'),            
    body('next_position').isFloat().withMessage('Next position must be a number'),
];
