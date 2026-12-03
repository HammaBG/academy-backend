import express from "express";
import {
  addAnswer,
  addQuestion,
  addReview,
  deleteCourse,
  editCourse,
  generateVideoUrl,
  createMuxUploadUrl,
  getMuxUploadAsset,
  getMuxPlaybackInfo,
  getAdminAllCourses,
  getAllCourses,
  getCourseByUser,
  getEnrolledCourses,
  getInstructorCourses,
  getSingleCourse,
  uploadCourse,
  assignCourseToUser,
  enrollFreeCourse,
  toggleVideoProgress,
  videoHeartbeat,
  reorderCourses
} from "../controllers/course.controller";
import { authorizeRoles, requireAuth } from "../middlewares/auth.middleware";

const courseRouter = express.Router();

courseRouter.post(
  "/create-course",
  requireAuth,
  authorizeRoles("admin", "instructor"),
  uploadCourse
);

courseRouter.put(
  "/edit-course/:id",
  requireAuth,
  authorizeRoles("admin", "instructor"),
  editCourse
);

courseRouter.put(
  "/reorder-courses",
  requireAuth,
  authorizeRoles("admin"),
  reorderCourses
);

courseRouter.get("/get-course/:id", getSingleCourse);

courseRouter.get("/get-courses", getAllCourses);

courseRouter.get(
  "/get-admin-courses",
  requireAuth,
  authorizeRoles("admin", "instructor", "sales"),
  getAdminAllCourses
);

courseRouter.get(
  "/get-instructor-courses",
  requireAuth,
  authorizeRoles("instructor", "admin"),
  getInstructorCourses
);

courseRouter.get("/get-course-content/:id", requireAuth, getCourseByUser);

courseRouter.get("/get-user-courses", requireAuth, getEnrolledCourses);

courseRouter.put("/add-question", requireAuth, addQuestion);

courseRouter.put("/add-answer", requireAuth, addAnswer);

courseRouter.put("/add-review/:id", requireAuth, addReview);

courseRouter.post("/toggle-video-progress", requireAuth, toggleVideoProgress);
courseRouter.post("/video-heartbeat", requireAuth, videoHeartbeat);

courseRouter.post(
  "/mux/upload-url",
  requireAuth,
  authorizeRoles("admin", "instructor"),
  createMuxUploadUrl
);

courseRouter.get(
  "/mux/asset/:uploadId",
  requireAuth,
  authorizeRoles("admin", "instructor"),
  getMuxUploadAsset
);

courseRouter.get("/mux/playback/:id", getMuxPlaybackInfo);

courseRouter.post("/getVdoCipherOTP", requireAuth, generateVideoUrl);

courseRouter.delete(
  "/delete-course/:id",
  requireAuth,
  authorizeRoles("admin"),
  deleteCourse
);

courseRouter.post(
  "/assign-course",
  requireAuth,
  authorizeRoles("admin"),
  assignCourseToUser
);

courseRouter.get(
  "/get-enrolled-courses",
  requireAuth,
  getEnrolledCourses
);
courseRouter.post("/:id/enroll-free", requireAuth, enrollFreeCourse);

export default courseRouter;
