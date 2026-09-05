import { query, param } from 'express-validator';

/**
 * Secure Pagination Validator for Users
 */
export const paginationValidator = [
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
    query('cursor').optional().isFloat().withMessage('Cursor must be a valid number'),
];

/**
 * Secure Search Validator
 * - Strips HTML tags
 * - Trims whitespace
 * - Ensures minimum length
 */
export const searchValidator = [
    query('q')
        .trim()
        .notEmpty().withMessage('Search query is required')
        .isLength({ min: 1, max: 100 }).withMessage('Search query must be between 1 and 100 characters')
        .escape() 
        .customSanitizer(value => value.replace(/<[^>]*>?/gm, '')),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
    query('cursor').optional().isFloat().withMessage('Cursor must be a valid number'),
];

/**
 * ID Parameter Validator for Content/Rows
 */
export const idParamValidator = [
    param('id').notEmpty().withMessage('ID is required').trim(),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
    query('cursor').optional().isFloat().withMessage('Cursor must be a valid number'),
    query('season').optional().isInt({ min: 1 }).withMessage('Season must be a positive integer'),
];


/**
 * Validator for fetching video URLs
 */
export const videoUrlValidator = [
    query('id').notEmpty().withMessage('Content ID is required').trim(),
    query('content_id').notEmpty().withMessage('Content ID is required').trim(),
    query('content_type').isIn(['movie', 'web_series']).withMessage('Invalid content type')
];
