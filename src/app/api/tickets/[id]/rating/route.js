import mongoose from "mongoose";
import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireRole } from "@/lib/rbac.js";
import { Ticket } from "@/models/index.js";

const ratingSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(300).optional().default(""),
});

export async function POST(request, context) {
  try {
    const { user: actor } = await requireRole(request, ["TENANT"]);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) throw new AppError("Invalid ticket ID.", 400, "INVALID_ID");
    const { rating, comment } = ratingSchema.parse(await request.json());

    const ticket = await Ticket.findOne({ _id: id, tenantId: actor._id });
    if (!ticket) throw new AppError("Ticket not found.", 404, "NOT_FOUND");
    if (ticket.status !== "RESOLVED") {
      throw new AppError("You can rate a ticket only after it is resolved.", 400, "NOT_RESOLVED");
    }

    ticket.rating = rating;
    ticket.ratingComment = comment;
    ticket.ratedAt = new Date();
    await ticket.save();

    return okResponse({ ticket }, "Thank you for your feedback!");
  } catch (err) {
    return handleApiError(err);
  }
}
