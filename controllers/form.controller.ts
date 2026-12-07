import { Request, Response } from "express";
import {
  createFormSchema,
  updateFormSchema,
  IForm,
  Form as FormModel,
  CONTACT_STATUSES,
  DELIVERY_STATUSES,
  CONTACT_REASONS_BY_STATUS,
  DELIVERY_FAILURE_REASONS,
} from "../models/form.model";
import { AuthenticatedRequest } from "../middlewares/auth.middleware";

// Helper: map MongoDB document to frontend structure
const toCamelCase = (data: any): IForm => {
  const doc = data.toObject ? data.toObject() : data;
  return {
    id: doc._id.toString(),
    fullName: doc.fullName,
    address: doc.address,
    phoneNumber: doc.phoneNumber,
    email: doc.email,
    courseName: doc.courseName,
    coursePrice: Number(doc.coursePrice),
    courseId: doc.courseId,
    contactStatus: doc.contactStatus,
    contactReason: doc.contactReason ?? null,
    deliveryStatus: doc.deliveryStatus,
    deliveryFailureReason: doc.deliveryFailureReason ?? null,
    notes: doc.notes || [],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

// Maps status values to the keys used in stats responses.
const CONTACT_STAT_KEYS: Record<string, string> = {
  pending: 'pending',
  contacted: 'contacted',
  confirmed: 'confirmed',
  callback: 'callback',
  'not-available': 'notAvailable',
  'not-interested': 'notInterested',
};

const DELIVERY_STAT_KEYS: Record<string, string> = {
  'not-started': 'notStarted',
  preparing: 'preparing',
  shipped: 'shipped',
  delivered: 'delivered',
  'delivery-failed': 'deliveryFailed',
  returned: 'returned',
  cancelled: 'cancelled',
};

const emptyBreakdown = () => ({
  contact: Object.fromEntries(Object.values(CONTACT_STAT_KEYS).map((k) => [k, 0])) as Record<string, number>,
  delivery: Object.fromEntries(Object.values(DELIVERY_STAT_KEYS).map((k) => [k, 0])) as Record<string, number>,
});

const countForms = (forms: any[]) => {
  const breakdown = emptyBreakdown();
  for (const form of forms) {
    const contactKey = CONTACT_STAT_KEYS[form.contactStatus];
    if (contactKey) breakdown.contact[contactKey]++;
    const deliveryKey = DELIVERY_STAT_KEYS[form.deliveryStatus];
    if (deliveryKey) breakdown.delivery[deliveryKey]++;
  }
  return breakdown;
};

/**
 * Create form submission
 */
export const createForm = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createFormSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Validation failed', details: parsed.error.format() });
      return;
    }

    const newForm = new FormModel(parsed.data);
    await newForm.save();

    res.status(201).json({
      success: true,
      message: "Form submitted successfully! We will contact you soon.",
      data: toCamelCase(newForm),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Get all form submissions
 * Optional query: contactStatus, deliveryStatus, courseId
 */
export const getAllForms = async (req: Request, res: Response): Promise<void> => {
  try {
    const { contactStatus, deliveryStatus, courseId } = req.query;

    const filter: any = {};
    if (contactStatus && CONTACT_STATUSES.includes(contactStatus as any)) {
      filter.contactStatus = contactStatus;
    }
    if (deliveryStatus && DELIVERY_STATUSES.includes(deliveryStatus as any)) {
      filter.deliveryStatus = deliveryStatus;
    }
    if (courseId) {
      filter.courseId = courseId;
    }

    const forms = await FormModel.find(filter).sort({ createdAt: -1 });

    if (!forms || forms.length === 0) {
      res.status(404).json({ success: false, error: "No form submissions found" });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Form submissions retrieved successfully",
      data: forms.map(toCamelCase),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Get form by ID
 */
export const getFormById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const form = await FormModel.findById(id);
    if (!form) {
      res.status(404).json({ success: false, error: "Form submission not found" });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Form submission retrieved successfully",
      data: toCamelCase(form),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Update form submission
 */
export const updateForm = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const form = await FormModel.findById(id);
    if (!form) {
      res.status(404).json({ success: false, error: "Form submission not found" });
      return;
    }

    const parsed = updateFormSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Validation failed', details: parsed.error.format() });
      return;
    }

    const body = parsed.data;

    // Contact status and reason. A reason must fit the final contact status.
    const contactStatus = body.contactStatus ?? form.contactStatus;
    let contactReason: string | null = body.contactReason !== undefined ? body.contactReason : form.contactReason ?? null;
    const allowedContactReasons: readonly string[] = CONTACT_REASONS_BY_STATUS[contactStatus] ?? [];
    if (contactReason && !allowedContactReasons.includes(contactReason)) {
      if (body.contactReason) {
        res.status(400).json({ success: false, error: `Reason "${contactReason}" does not apply to status "${contactStatus}"` });
        return;
      }
      // Status changed and the old reason no longer applies.
      contactReason = null;
    }

    // Delivery status and failure reason. A failure reason only applies to delivery-failed.
    const deliveryStatus = body.deliveryStatus ?? form.deliveryStatus;
    let deliveryFailureReason: string | null = body.deliveryFailureReason !== undefined
      ? body.deliveryFailureReason
      : form.deliveryFailureReason ?? null;
    if (deliveryFailureReason && deliveryStatus !== 'delivery-failed') {
      if (body.deliveryFailureReason) {
        res.status(400).json({ success: false, error: `Failure reason only applies to "delivery-failed"` });
        return;
      }
      deliveryFailureReason = null;
    }
    if (deliveryFailureReason && !(DELIVERY_FAILURE_REASONS as readonly string[]).includes(deliveryFailureReason)) {
      res.status(400).json({ success: false, error: 'Invalid delivery failure reason' });
      return;
    }

    form.contactStatus = contactStatus;
    form.contactReason = contactReason as any;
    form.deliveryStatus = deliveryStatus;
    form.deliveryFailureReason = deliveryFailureReason as any;

    if (body.fullName !== undefined) form.fullName = body.fullName;
    if (body.address !== undefined) form.address = body.address;
    if (body.phoneNumber !== undefined) form.phoneNumber = body.phoneNumber;
    if (body.email !== undefined) form.email = body.email;
    if (body.courseName !== undefined) form.courseName = body.courseName;
    if (body.coursePrice !== undefined) form.coursePrice = body.coursePrice;
    if (body.courseId !== undefined) form.courseId = body.courseId;

    await form.save();

    res.status(200).json({
      success: true,
      message: "Form submission updated successfully",
      data: toCamelCase(form),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Delete form submission
 */
export const deleteForm = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const form = await FormModel.findByIdAndDelete(id);
    if (!form) {
      res.status(404).json({ success: false, error: "Form submission not found" });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Form submission deleted successfully",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Get form statistics
 */
export const getFormStats = async (req: Request, res: Response): Promise<void> => {
  try {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const forms = await FormModel.find();
    const total = forms.length;

    let lastWeek = 0;
    let todayCount = 0;

    const courseStatsMap: Record<string, any> = {};

    forms.forEach((form: any) => {
      const createdAtDate = new Date(form.createdAt);
      if (createdAtDate >= sevenDaysAgo) lastWeek++;
      if (createdAtDate >= today) todayCount++;

      const cId = form.courseId;
      if (!courseStatsMap[cId]) {
        courseStatsMap[cId] = { _id: cId, courseName: form.courseName, totalSubmissions: 0, totalRevenue: 0, forms: [] };
      }
      courseStatsMap[cId].totalSubmissions++;
      courseStatsMap[cId].totalRevenue += Number(form.coursePrice || 0);
      courseStatsMap[cId].forms.push(form);
    });

    const courseStats = Object.values(courseStatsMap)
      .map((c: any) => {
        const { forms: courseForms, ...rest } = c;
        return { ...rest, ...countForms(courseForms) };
      })
      .sort((a: any, b: any) => b.totalSubmissions - a.totalSubmissions);

    const overall = countForms(forms);

    res.status(200).json({
      success: true,
      message: "Form statistics retrieved successfully",
      data: {
        total,
        lastWeek,
        today: todayCount,
        contact: overall.contact,
        delivery: overall.delivery,
        courseStats,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Get forms by course ID
 */
export const getFormsByCourseId = async (req: Request, res: Response): Promise<void> => {
  try {
    const { courseId } = req.params;
    const { contactStatus, deliveryStatus } = req.query;

    const filter: any = { courseId };
    if (contactStatus && CONTACT_STATUSES.includes(contactStatus as any)) {
      filter.contactStatus = contactStatus;
    }
    if (deliveryStatus && DELIVERY_STATUSES.includes(deliveryStatus as any)) {
      filter.deliveryStatus = deliveryStatus;
    }

    const forms = await FormModel.find(filter).sort({ createdAt: -1 });

    if (forms.length === 0) {
      res.status(404).json({ success: false, error: "No form submissions found for this course" });
      return;
    }

    const courseStat = {
      _id: courseId,
      courseName: forms[0].courseName,
      totalSubmissions: forms.length,
      totalRevenue: forms.reduce((sum: number, f: any) => sum + Number(f.coursePrice || 0), 0),
      ...countForms(forms),
    };

    res.status(200).json({
      success: true,
      message: "Course form submissions retrieved successfully",
      data: forms.map(toCamelCase),
      courseStats: courseStat,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Add note to a form submission
 */
export const addNote = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { text } = req.body;

    if (!text || text.trim().length === 0) {
      res.status(400).json({ success: false, error: "Note text is required" });
      return;
    }

    const form = await FormModel.findById(id);

    if (!form) {
      res.status(404).json({ success: false, error: "Form submission not found" });
      return;
    }

    const notesList = form.notes || [];
    const newNote = {
      text: text.trim(),
      createdAt: new Date()
    };

    notesList.push(newNote as any);
    form.notes = notesList;
    await form.save();

    res.status(200).json({
      success: true,
      message: "Note added successfully",
      data: form.notes || [],
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Get all notes from a form submission
 */
export const getNotes = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const form = await FormModel.findById(id);

    if (!form) {
      res.status(404).json({ success: false, error: "Form submission not found" });
      return;
    }

    const notes = form.notes || [];

    const sortedNotes = notes.sort((a: any, b: any) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return dateB - dateA;
    });

    res.status(200).json({
      success: true,
      message: "Notes retrieved successfully",
      data: sortedNotes,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

/**
 * Delete a note from a form submission
 */
export const deleteNote = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, noteId } = req.params;

    const form = await FormModel.findById(id);

    if (!form) {
      res.status(404).json({ success: false, error: "Form submission not found" });
      return;
    }

    const notesList = form.notes || [];
    
    const noteIndex = notesList.findIndex((note: any, index: number) => {
      if (note._id) return note._id.toString() === noteId;
      return index.toString() === noteId;
    });

    if (noteIndex === -1) {
      res.status(404).json({ success: false, error: "Note not found" });
      return;
    }

    notesList.splice(noteIndex, 1);
    form.notes = notesList;
    await form.save();

    res.status(200).json({
      success: true,
      message: "Note deleted successfully",
      data: form.notes || [],
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Internal Server Error' });
  }
};

export default {
  createForm,
  getAllForms,
  getFormById,
  updateForm,
  deleteForm,
  getFormStats,
  getFormsByCourseId,
  addNote,
  getNotes,
  deleteNote
};
