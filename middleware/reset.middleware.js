import jwt from "jsonwebtoken";

import { SHORT_TOKEN_SECRET } from "../config/env.js";

import logger from "../libs/logger.js";

const resetMiddleware = async (req, res, next) => {
	try {
		let token = req.headers.authorization != undefined ? req.headers.authorization.startsWith("Bearer") : "";

		let error1 = "";
    
	    if (!token) {
	     	error1 = new Error("Access Denied / Unauthorized request");
	     	error1.statusCode = 401;
	     	throw error1;
	    }

	    try {
	        // logger.info(req.headers.authorization);
	      
	        if (req.headers.authorization.startsWith("Bearer")) {
	          token = req.headers.authorization?.split(' ')[1]; // Get token from "Bearer <token>"
	        }
	      
	        // logger.info(token);
	      
	        const verifiedUser = await jwt.verify(token, SHORT_TOKEN_SECRET);

	        // logger.info(verifiedUser);

	        req.user = verifiedUser; // Attach user info to request
	        next(); // Proceed to next middleware or route handler
	    } catch (err) {
	    	logger.info(err);
	        error1 = new Error("Invalid Token");
	        error1.statusCode = 401;
	        throw error1;
	    }
	}

	catch (error) {
		next(error);
	}
}

export default resetMiddleware;