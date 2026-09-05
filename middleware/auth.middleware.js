import jwt from "jsonwebtoken";

import { ACCESS_TOKEN_SECRET } from "../config/env.js";

import logger from "../libs/logger.js";

const authMiddleware = async (req, res, next) => {
	try {
		let token = req.headers.authorization != undefined ? req.headers.authorization.startsWith("Bearer") : "";
        
	    if (!token) {
	     	const error1 = new Error("Access Denied / Unauthorized request");
	     	error1.statusCode = 401;
	     	throw error1;
	    }

	    try {
	        // logger.info(req.headers.authorization);
	      
	        if (req.headers.authorization.startsWith("Bearer")) {
	          token = req.headers.authorization?.split(' ')[1]; // Get token from "Bearer <token>"
	        }
	      
	        // logger.info(token);
	      
	        const verifiedUser = await jwt.verify(token, ACCESS_TOKEN_SECRET);
            // logger.info(verifiedUser);
	        req.user = verifiedUser; // Attach user info to request
	        next(); // Proceed to next middleware or route handler
	    } catch (err) {
	        const error1 = new Error("Invalid Token");
	        error1.statusCode = 401;
	        throw error1;
	    }
	}

	catch (error) {
		next(error);
	}
}

export const optionalAuthMiddleware = async (req, res, next) => {
	try {
		const authHeader = req.headers.authorization;
		if (!authHeader || !authHeader.startsWith("Bearer")) {
			return next(); // Not logged in, continue as guest
		}

		const token = authHeader.split(' ')[1];
		try {
			const verifiedUser = await jwt.verify(token, ACCESS_TOKEN_SECRET);
			req.user = verifiedUser;
			next();
		} catch (err) {
			// Invalid token - we could either block or just treat as guest
			// Usually safer to treat as guest if we want optionality, 
			// but better to just let it pass without req.user
			next();
		}
	} catch (error) {
		next(error);
	}
};

export default authMiddleware;