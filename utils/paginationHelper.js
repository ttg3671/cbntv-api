/**
 * Internal Helper for Cursor Pagination
 * @param {Object} db - Database connection
 * @param {string} query - Base SQL query
 * @param {Array} params - Base query parameters
 * @param {number|null} cursor - The cursor (ID) to start after
 * @param {number} limit - Number of items to fetch
 * @param {string} idField - The qualified ID field name (e.g., 'sc.id')
 */
export const getCursorResults = async (db, query, params, cursor, limit, idField = 'id') => {
    let sql = query;
    const sqlParams = [...params];

    if (cursor) {
        // More robust check for top-level WHERE: 
        // A top-level WHERE typically appears after the last closing parenthesis of any subqueries
        const baseSql = sql.toLowerCase();
        const lastWhere = baseSql.lastIndexOf('where');
        const lastParen = baseSql.lastIndexOf(')');
        const hasTopLevelWhere = lastWhere > lastParen;

        sql += (hasTopLevelWhere ? ' AND ' : ' WHERE ') + `${idField} > ?`;
        sqlParams.push(cursor);
    }

    sql += ` ORDER BY ${idField} ASC LIMIT ?`;
    sqlParams.push(limit + 1);

    const [rows] = await db.query(sql, sqlParams);
    
    const hasMore = rows.length > limit;
    const result = hasMore ? rows.slice(0, limit) : rows;
    
    // Extract the cursor value from the last record.
    // If idField is 'm.sort_order', we look for the property 'sort_order'.
    const cursorProp = idField.includes('.') ? idField.split('.').pop() : idField;
    const nextCursor = hasMore ? result[result.length - 1][cursorProp] : null;

    return { result, nextCursor, hasMore };
};

/**
 * Extract cursor pagination parameters from query
 * @param {Object} query - Request query object
 * @param {number} defaultLimit - Default items per page (default: 10)
 * @returns {Object} { limit, cursor }
 */
export const getCursorPaginationParams = (query, defaultLimit = 10) => {
  const limit = parseInt(query.limit || defaultLimit) || defaultLimit;
  const cursor = query.cursor ? parseFloat(query.cursor) : null;

  return {
    limit,
    cursor
  };
};

/**
 * Send a successful empty response with pagination info
 */
export const sendEmptySuccess = (res, pageNumber = 1, totalPages = 1, totalCount = 0, itemsPerPage = 10) => {
  return res.status(200).json({
    isSuccess: true,
    data: {
      result: [],
      currentPage: pageNumber,
      totalCount,
      totalPages,
      itemsPerPage
    }
  });
};

/**
 * Send a successful response without pagination
 */
export const sendSuccess = (res, data, message = '') => {
  return res.status(200).json({
    isSuccess: true,
    data,
    ...(message && { message })
  });
};

/**
 * Send a successful cursor-based paginated response
 */
export const sendCursorPaginatedResponse = (res, result, paginationInfo) => {
  return res.status(200).json({
    isSuccess: true,
    data: result,
    ...paginationInfo
  });
};

/**
 * Async handler wrapper to catch errors
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * Execute a database transaction (MySQL)
 * @param {Object} pool - Database connection pool
 * @param {Function} callback - Async function to execute within transaction
 * @returns {Promise<*>} Result from callback function
 */
export const withTransaction = async (pool, callback) => {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};
