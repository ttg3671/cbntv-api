import cloudinary from "../config/cloudinary.js";
import { asyncHandler, sendSuccess } from "../utils/paginationHelper.js";
import { handleValidationErrors, createError } from "../utils/validationHelper.js";

/**
 * Generates a signed Cloudinary upload signature.
 * Used on the client-side for secure direct uploads.
 */
export const getSignature = asyncHandler(async (req, res) => {
    handleValidationErrors(req);

    const timestamp = Math.round(Date.now() / 1000);

    // ONLY include params Cloudinary expects
    const paramsToSign = {
        timestamp,
        folder: "uploads" // optional but recommended
    };

    const signature = cloudinary.utils.api_sign_request(
        paramsToSign,
        cloudinary.config().api_secret
    );

    sendSuccess(res, {
        signature,
        timestamp,
        folder: "uploads", // send this to frontend too
        cloud_name: cloudinary.config().cloud_name,
        api_key: cloudinary.config().api_key
    });
});


/**
 * Deletes an asset from Cloudinary.
 * Expects public_id in req.body.
 */
export const deleteAsset = asyncHandler(async (req, res) => {
    handleValidationErrors(req);
    const { public_id } = req.body;

    const timestamp = Math.round(Date.now() / 1000);

    const paramsToSign = {
        public_id,
        timestamp
    };

    const signature = cloudinary.utils.api_sign_request(
        paramsToSign,
        cloudinary.config().api_secret
    );

    res.json({
        signature,
        timestamp,
        api_key: cloudinary.config().api_key,
        cloud_name: cloudinary.config().cloud_name
    });
});
