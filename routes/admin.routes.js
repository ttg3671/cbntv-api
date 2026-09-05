import express from 'express';
import * as adminControllers from '../controllers/admin.controllers.js';
import * as adminValidators from '../validators/admin.validators.js';
import authMiddleware from '../middleware/auth.middleware.js';

const router = express.Router();

router.use(authMiddleware);

// --- Categories ---
router.post('/categories', adminValidators.categoryValidator, adminControllers.createCategory);
router.get('/categories', adminValidators.paginationValidator, adminControllers.getCategories);
router.get('/categories/sub-categories', adminControllers.getCategoriesWithSubcategories);
router.get('/categories/collections/:id', adminValidators.idParamValidator, adminControllers.getContentCollections);
router.put('/categories/:id', adminValidators.idParamValidator, adminValidators.categoryValidator, adminControllers.updateCategory);
router.delete('/categories/:id', adminValidators.idParamValidator, adminControllers.deleteCategory);

// --- Sub-Categories ---
router.post('/sub-categories', adminValidators.subCategoryValidator, adminControllers.createSubCategory);
router.get('/sub-categories', adminValidators.paginationValidator, adminControllers.getSubCategories);
router.put('/sub-categories/:id', adminValidators.idParamValidator, adminValidators.subCategoryValidator, adminControllers.updateSubCategory);
router.delete('/sub-categories/:id', adminValidators.idParamValidator, adminControllers.deleteSubCategory);

// --- Collections ---
router.post('/collections', adminValidators.collectionValidator, adminControllers.createCollection);
router.get('/collections', adminValidators.paginationValidator, adminControllers.getCollections);
router.put('/collections/:id', adminValidators.idParamValidator, adminValidators.collectionValidator, adminControllers.updateCollection);
router.delete('/collections/:id', adminValidators.idParamValidator, adminControllers.deleteCollection);

// --- Content ---
router.post('/content', adminValidators.contentValidator, adminControllers.createContent);
router.get('/content', adminValidators.paginationValidator, adminControllers.getContents);
router.put('/content/:id', adminValidators.idParamValidator, adminValidators.contentValidator, adminControllers.updateContent);
router.delete('/content/:id', adminValidators.idParamValidator, adminControllers.deleteContent);

// --- Episodes ---
router.post('/episodes', adminValidators.episodeValidator, adminControllers.createEpisode);
router.get('/episodes', adminValidators.paginationValidator, adminControllers.getEpisodes);
router.put('/episodes/:id', adminValidators.idParamValidator, adminValidators.episodeValidator, adminControllers.updateEpisode);
router.delete('/episodes/:id', adminValidators.idParamValidator, adminControllers.deleteEpisode);

// --- Media Assets ---
router.post('/media-assets', adminValidators.mediaAssetValidator, adminControllers.createMediaAsset);
router.get('/media-assets/:id/:content_type', adminValidators.idParamValidator, adminControllers.getMediaAssetById);
router.put('/media-assets/:id', adminValidators.idParamValidator, adminValidators.mediaAssetValidator, adminControllers.updateMediaAsset);
router.delete('/media-assets/:id', adminValidators.idParamValidator, adminControllers.deleteMediaAsset);

// --- Plans ---
router.post('/plans', adminValidators.planValidator, adminControllers.createPlan);
router.get('/plans', adminValidators.paginationValidator, adminControllers.getPlans);
router.put('/plans/:id', adminValidators.idParamValidator, adminValidators.planValidator, adminControllers.updatePlan);
router.delete('/plans/:id', adminValidators.idParamValidator, adminControllers.deletePlan);

// --- Mappings ---
router.post('/content-subcat-map', adminValidators.contentSubcatMapValidator, adminControllers.mapContentSubcat);
router.put('/content-subcat-map', adminValidators.contentSubcatMapValidator, adminControllers.updateContentSubcat);
router.get('/content/:id/sub-categories', adminValidators.idParamValidator, adminControllers.getContentSubcatMaps);

router.post('/content-collection-map', adminValidators.contentCollectionMapValidator, adminControllers.mapContentCollection);
router.put('/content-collection-map', adminValidators.contentCollectionMapValidator, adminControllers.updateContentCollection);
router.get('/content-collection-map/:id', adminValidators.paginationValidator, adminControllers.getContentCollectionMaps);
router.put('/content-collection-map/order', adminValidators.updateContentOrderValidator, adminControllers.updateContentOrder);

// --- Sliders ---
router.post('/sliders', adminValidators.sliderValidator, adminControllers.createSlider);
router.get('/sliders', adminValidators.paginationValidator, adminControllers.getSliders);
router.put('/sliders/positions', adminValidators.updateSliderPositionsValidator, adminControllers.updateSliderPositions);
router.put('/sliders/:id', adminValidators.idParamValidator, adminValidators.sliderValidator, adminControllers.updateSlider);
router.delete('/sliders/:id', adminValidators.idParamValidator, adminControllers.deleteSlider);

// --- Homepage Layout ---
router.post('/homepage-layout', adminValidators.homepageLayoutValidator, adminControllers.createHomepageLayout);
router.get('/homepage-layout', adminValidators.paginationValidator, adminControllers.getHomepageLayouts);
router.put('/homepage-layout/positions', adminValidators.updateHomepageLayoutPositionsValidator, adminControllers.updateHomepageLayoutPositions);
router.put('/homepage-layout/:id', adminValidators.idParamValidator, adminValidators.homepageLayoutValidator, adminControllers.updateHomepageLayout);
router.delete('/homepage-layout/:id', adminValidators.idParamValidator, adminControllers.deleteHomepageLayout);

// --- Users ---
router.get('/users', adminValidators.paginationValidator, adminControllers.getUsers);

export default router;
