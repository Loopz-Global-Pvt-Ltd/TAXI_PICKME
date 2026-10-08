import { NextResponse } from "next/server"
import { sendEmail } from "@/lib/email/mailer"
import {
  ContactData,
  generateAdminContactEmail,
  generateAdminContactText,
  generateGuestContactEmail,
  generateGuestContactText,
} from "@/lib/email/contactTemplate"

// Simple in-memory rate limiter to prevent basic email flooding
const rateLimitMap = new Map<string, { count: number, timestamp: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute window
const MAX_REQUESTS_PER_WINDOW = 3; // Max 3 requests per IP per minute

function isRateLimited(ip: string): boolean {
  if (!ip || ip === "unknown") return false; // Can't rate limit unknown IPs safely

  const now = Date.now();
  const userRate = rateLimitMap.get(ip);

  if (userRate && (now - userRate.timestamp < RATE_LIMIT_WINDOW_MS)) {
    if (userRate.count >= MAX_REQUESTS_PER_WINDOW) {
      return true;
    }
    userRate.count++;
  } else {
    rateLimitMap.set(ip, { count: 1, timestamp: now });
  }

  // Cleanup old entries randomly to prevent memory leak
  if (Math.random() < 0.1) {
    for (const [key, value] of rateLimitMap.entries()) {
      if (now - value.timestamp > RATE_LIMIT_WINDOW_MS) {
        rateLimitMap.delete(key);
      }
    }
  }

  return false;
}

// Basic HTML sanitizer mapping
const sanitizeHtml = (str: string) => {
  return str.replace(/[&<>"']/g, (match) => {
    const escape: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return escape[match] || match;
  });
};

export async function POST(req: Request) {
  try {
    // 1. Rate Limiting Check
    const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "unknown";
    if (isRateLimited(ip)) {
      return NextResponse.json({ success: false, error: "Too many requests. Please try again in a minute." }, { status: 429 });
    }

    const body = await req.json();

    // 2. Strict Input Extraction & Type Enforcement
    const rawName = typeof body?.name === 'string' ? body.name.trim() : "";
    const rawMessage = typeof body?.message === 'string' ? body.message.trim() : "";
    const rawEmail = typeof body?.email === 'string' ? body.email.trim() : null;
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : null;
    const rawSubject = typeof body?.subject === 'string' ? body.subject.trim() : null;

    // 3. Validation Rules
    if (!rawName || !rawMessage) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    if (rawName.length > 100) return NextResponse.json({ success: false, error: "Name is too long (max 100 characters)" }, { status: 400 });
    if (rawMessage.length > 2000) return NextResponse.json({ success: false, error: "Message is too long (max 2000 characters)" }, { status: 400 });
    
    if (rawEmail) {
      if (rawEmail.length > 150) return NextResponse.json({ success: false, error: "Email is too long" }, { status: 400 });
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(rawEmail)) {
        return NextResponse.json({ success: false, error: "Invalid email format" }, { status: 400 });
      }
    }

    if (rawPhone && rawPhone.length > 20) return NextResponse.json({ success: false, error: "Phone number is too long (max 20 characters)" }, { status: 400 });
    if (rawSubject && rawSubject.length > 150) return NextResponse.json({ success: false, error: "Subject is too long (max 150 characters)" }, { status: 400 });

    // 4. Sanitization
    const data: ContactData = {
      name: sanitizeHtml(rawName),
      email: rawEmail ? sanitizeHtml(rawEmail) : null,
      phone: rawPhone ? sanitizeHtml(rawPhone) : null,
      subject: rawSubject ? sanitizeHtml(rawSubject) : null,
      message: sanitizeHtml(rawMessage),
      createdAt: new Date().toISOString(),
    };

    const adminEmail = process.env.CONTACT_ADMIN_EMAIL || process.env.SMTP_FROM_EMAIL;
    if (!adminEmail) {
      return NextResponse.json({ success: false, error: "Admin email not configured" }, { status: 500 });
    }

    // 5. Send admin notification
    await sendEmail({
      to: adminEmail,
      subject: `New Contact Message${data.subject ? `: ${data.subject}` : ""}`,
      html: generateAdminContactEmail(data),
      text: generateAdminContactText(data),
    });

    // 6. Send acknowledgement to visitor if email provided
    if (data.email) {
      await sendEmail({
        to: data.email,
        subject: "We've received your message",
        html: generateGuestContactEmail(data),
        text: generateGuestContactText(data),
      });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: "Internal server error occurred." }, { status: 500 });
  }
}
