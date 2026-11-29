import { z } from "zod";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { handle, ok, parseBody } from "@/lib/api";
import { sendEmail } from "@/lib/services/email";

export const dynamic = "force-dynamic";

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(20),
  area: z.string().trim().max(120).optional().default(""),
  message: z.string().trim().min(3).max(2000),
});

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await parseBody(request, contactSchema);

    await db
      .insert(auditLogs)
      .values({
        action: "contact.inquiry",
        entity: "contact",
        entityId: payload.phone,
        metadata: payload,
      })
      .catch(() => undefined);

    const adminEmail = process.env.ADMIN_EMAIL;
    if (adminEmail) {
      await sendEmail({
        to: adminEmail,
        subject: `VeggieFlick Inquiry from ${payload.name}`,
        html: `<p><strong>Name:</strong> ${payload.name}</p><p><strong>Phone:</strong> ${payload.phone}</p><p><strong>Area:</strong> ${payload.area || "N/A"}</p><p><strong>Message:</strong> ${payload.message}</p>`,
      }).catch(() => undefined);
    }

    return ok({ received: true });
  });
}
