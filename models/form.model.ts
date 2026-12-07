import mongoose, { Schema } from "mongoose";
import { z } from "zod";

export const CONTACT_STATUSES = [
  'pending',
  'contacted',
  'confirmed',
  'callback',
  'not-available',
  'not-interested',
] as const;

export const DELIVERY_STATUSES = [
  'not-started',
  'preparing',
  'shipped',
  'delivered',
  'delivery-failed',
  'returned',
  'cancelled',
] as const;

// Reasons that explain a negative contact outcome.
export const CONTACT_REASONS_BY_STATUS: Record<string, readonly string[]> = {
  'not-interested': ['price', 'chose-other-course', 'no-longer-needed', 'other'],
  'not-available': ['no-answer', 'wrong-number', 'unreachable'],
};

// Reasons that explain a failed delivery.
export const DELIVERY_FAILURE_REASONS = ['wrong-address', 'unreachable', 'refused', 'other'] as const;

const ALL_CONTACT_REASONS = Array.from(new Set(Object.values(CONTACT_REASONS_BY_STATUS).flat()));

export type ContactStatus = (typeof CONTACT_STATUSES)[number];
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export type ContactReason = string;
export type DeliveryFailureReason = (typeof DELIVERY_FAILURE_REASONS)[number];

export interface INote {
  text: string;
  createdAt?: string;
}

export interface IForm {
  id?: string;
  _id?: string;
  fullName: string;
  address: string;
  phoneNumber: string;
  email?: string;
  courseName: string;
  coursePrice: number;
  courseId: string;
  contactStatus: ContactStatus;
  contactReason?: ContactReason | null;
  deliveryStatus: DeliveryStatus;
  deliveryFailureReason?: DeliveryFailureReason | null;
  notes?: INote[];
  createdAt?: string;
  updatedAt?: string;
}

export const createFormSchema = z.object({
  fullName: z.string().min(1, 'Full name is required').max(100, 'Full name cannot exceed 100 characters'),
  address: z.string().min(1, 'Address is required').max(200, 'Address cannot exceed 200 characters'),
  phoneNumber: z.string().min(1, 'Phone number is required').refine((val) => {
    const digitsCount = (val.match(/\d/g) || []).length;
    return digitsCount >= 8;
  }, {
    message: 'Phone number must contain at least 8 digits',
  }),
  email: z.string().email('Please enter a valid email').or(z.literal("")).optional().default(""),
  courseName: z.string().min(1, 'Course name is required').max(200, 'Course name cannot exceed 200 characters'),
  coursePrice: z.number().min(0, 'Course price cannot be negative'),
  courseId: z.string().min(1, 'Course ID is required'),
});

export const updateFormSchema = z.object({
  contactStatus: z.enum(CONTACT_STATUSES).optional(),
  contactReason: z.enum(ALL_CONTACT_REASONS as [string, ...string[]]).nullable().optional(),
  deliveryStatus: z.enum(DELIVERY_STATUSES).optional(),
  deliveryFailureReason: z.enum(DELIVERY_FAILURE_REASONS).nullable().optional(),
  fullName: z.string().max(100).optional(),
  address: z.string().max(200).optional(),
  phoneNumber: z.string().refine((val) => {
    const digitsCount = (val.match(/\d/g) || []).length;
    return digitsCount >= 8;
  }, {
    message: 'Phone number must contain at least 8 digits',
  }).optional(),
  email: z.string().email().or(z.literal("")).optional(),
  courseName: z.string().max(200).optional(),
  coursePrice: z.number().min(0).optional(),
  courseId: z.string().optional(),
});

const NoteSchema = new Schema({
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

const FormSchema = new Schema({
  fullName: { type: String, required: true },
  address: { type: String, required: true },
  phoneNumber: { type: String, required: true },
  email: { type: String, default: "" },
  courseName: { type: String, required: true },
  coursePrice: { type: Number, required: true },
  courseId: { type: String, required: true },
  contactStatus: {
    type: String,
    enum: CONTACT_STATUSES,
    default: 'pending'
  },
  contactReason: {
    type: String,
    enum: ALL_CONTACT_REASONS,
    default: null
  },
  deliveryStatus: {
    type: String,
    enum: DELIVERY_STATUSES,
    default: 'not-started'
  },
  deliveryFailureReason: {
    type: String,
    enum: DELIVERY_FAILURE_REASONS,
    default: null
  },
  notes: { type: [NoteSchema], default: [] }
}, {
  timestamps: true
});

export const Form = mongoose.models.Form || mongoose.model("Form", FormSchema);
