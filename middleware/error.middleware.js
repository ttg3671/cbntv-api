const errorMiddleware = (err, req, res, next) => {
    try {
      let statusCode = err.statusCode || 500;
  
      console.log(err);
  
      const response = {
        isSuccess: false,
        message: err.message || 'Internal Server Error',
      };
  
      // Optionally include old input (e.g., for form resubmission)
      if (err.oldInput) response.oldInput = err.oldInput;
  
      // Include validation errors or any additional metadata
      if (err.data) response.data = err.data;

      // if (err.code === 'ER_DUP_ENTRY') {
      //   statusCode = 400;
      //   const sqlMsg = err.sqlMessage || '';
        
      //   if (sqlMsg.includes('position') || sqlMsg.includes('unique_position')) {
      //     response.message = 'This position is already taken';
      //   } else if (sqlMsg.includes('unique_sort_per_collection') || sqlMsg.includes('sort_order')) {
      //     response.message = 'This sort order is already taken in this collection';
      //   } else if (sqlMsg.includes('category_name')) {
      //     response.message = 'Category name already exists';
      //   } else if (sqlMsg.includes('sub_category_name')) {
      //     response.message = 'Sub-category name already exists in this category';
      //   } else if (sqlMsg.includes('slug')) {
      //     response.message = 'Slug or identifier already exists';
      //   } else if (sqlMsg.includes('title')) {
      //     response.message = 'Content with this title already exists';
      //   } else if (sqlMsg.includes('episodes') || sqlMsg.includes('episode_number') || sqlMsg.includes('season_number')) {
      //     response.message = 'This episode number already exists for the selected season';
      //   } else if (sqlMsg.includes('unique_content') || sqlMsg.includes('content_source') || sqlMsg.includes('source_id')) {
      //     response.message = 'This content already exists in the homepage layout';
      //   } else {
      //     response.message = 'Duplicate entry: value already exists';
      //   }
      // }
  
      // Always include stack trace as requested
      response.stack = err.stack;
  
      res.status(statusCode).json(response);
    } 
  
    catch (error) {
      logger.error('Error in error handler:', error);
      res.status(500).json({
        isSuccess: false,
        message: 'Unexpected error occurred in error handler',
      });
    }
};
  
export default errorMiddleware;
