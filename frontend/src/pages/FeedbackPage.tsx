import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, MessageSquareHeart, Send, Star } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { issuesApi } from "@/services/api";
import type { IssuePriority, IssueType, ReportedIssue } from "@/types";

type FeedbackCategory =
  | "general"
  | "feature"
  | "bug"
  | "delivery"
  | "safety"
  | "account";

const CATEGORY_META: Record<
  FeedbackCategory,
  { label: string; issueType: IssueType; prefix: string; priority: IssuePriority }
> = {
  general: { label: "General Feedback", issueType: "other", prefix: "Feedback", priority: "low" },
  feature: { label: "Feature Suggestion", issueType: "other", prefix: "Feature Request", priority: "medium" },
  bug: { label: "Bug / Error Report", issueType: "platform_bug", prefix: "Bug Report", priority: "high" },
  delivery: { label: "Delivery Experience", issueType: "delivery_delay", prefix: "Delivery Feedback", priority: "medium" },
  safety: { label: "Food Safety Feedback", issueType: "food_safety", prefix: "Safety Feedback", priority: "high" },
  account: { label: "Account / Support", issueType: "account_issue", prefix: "Support", priority: "medium" },
};

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Excellent",
};

export const FeedbackPage: React.FC = () => {
  const { user } = useAuth();
  const [category, setCategory] = useState<FeedbackCategory>("general");
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const [history, setHistory] = useState<ReportedIssue[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const loadMine = useCallback(async () => {
    try {
      const rows = await issuesApi.mine();
      setHistory(rows);
    } catch {
      // Keep page usable even if history fetch temporarily fails
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  useRealtimeEvents(["issue_updated"], loadMine);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSuccessMsg("");
    setErrMsg("");

    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();
    if (trimmedSubject.length < 3) {
      setErrMsg("Please enter a subject (at least 3 characters).");
      return;
    }
    if (trimmedMessage.length < 3) {
      setErrMsg("Please share your feedback message (at least 3 characters).");
      return;
    }

    const meta = CATEGORY_META[category];
    const finalSubject = `[${meta.prefix} • ${rating}/5★] ${trimmedSubject}`.slice(0, 200);
    const finalDescription = `Rating: ${rating}/5 (${RATING_LABELS[rating]})\nCategory: ${meta.label}\nRole: ${user?.role || "user"}\n\n${trimmedMessage}`;

    setSubmitting(true);
    try {
      await issuesApi.submit({
        issue_type: meta.issueType,
        subject: finalSubject,
        description: finalDescription,
        priority: meta.priority,
      });
      setSubject("");
      setMessage("");
      setRating(5);
      setCategory("general");
      setSuccessMsg("Thank you! Your feedback has been saved and shared with the FoodBridge AI team.");
      await loadMine();
    } catch (err) {
      setErrMsg(extractErrorMessage(err, "Could not submit feedback right now."));
    } finally {
      setSubmitting(false);
    }
  };

  const activeStar = hoverRating || rating;

  return (
    <AppLayout title="Feedback & Suggestions">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Top Banner */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#121512] via-[#101410] to-[#F26B27]/15 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              Help Us Improve FoodBridge AI
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              Share Your Feedback
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Rate your experience, suggest features, or report any issue. Every message is stored in the database and reviewed directly by our admin team.
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#F26B27]/35 bg-[#F26B27]/15 text-[#F26B27]">
            <MessageSquareHeart className="h-6 w-6" />
          </div>
        </div>

        {/* Feedback Form */}
        <Card>
          <CardHeader>
            <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
              Submit Feedback
            </h3>
            <p className="text-xs text-stone-400">
              Submitting as <strong className="text-[#F5F5F0]">{user?.full_name}</strong> ({user?.email})
            </p>
          </CardHeader>
          <CardContent>
            {successMsg && (
              <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
            {errMsg && (
              <div className="mb-5 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
                {errMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Interactive Star Rating */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Overall Experience Rating
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      aria-label={`Rate ${star} out of 5`}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 transition-all hover:border-[#F26B27]/50 hover:bg-[#F26B27]/10"
                    >
                      <Star
                        className={`h-6 w-6 transition-colors ${
                          star <= activeStar
                            ? "fill-[#F26B27] text-[#F26B27]"
                            : "text-stone-600"
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-sm font-semibold text-[#F5F5F0]">
                    {activeStar}/5 — {RATING_LABELS[activeStar]}
                  </span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Feedback Category">
                  <Select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                  >
                    {Object.entries(CATEGORY_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField label="Subject">
                  <Input
                    required
                    minLength={3}
                    maxLength={160}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Short summary of your feedback"
                  />
                </FormField>
              </div>

              <FormField label="Your Message">
                <Textarea
                  rows={5}
                  required
                  minLength={3}
                  maxLength={3500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us what worked well, what we can improve, or what feature you would like next..."
                />
              </FormField>

              <div className="flex justify-end">
                <Button type="submit" size="lg" loading={submitting}>
                  <Send className="h-4 w-4" />
                  Submit Feedback
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* User's Submitted Feedback History */}
        <Card>
          <CardHeader>
            <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
              My Submitted Feedback &amp; Reports ({history.length})
            </h3>
            <p className="text-xs text-stone-400">
              Track status updates and replies from the FoodBridge AI team in real time.
            </p>
          </CardHeader>
          <CardContent>
            {loadingHistory ? (
              <div className="space-y-3">
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
              </div>
            ) : history.length === 0 ? (
              <EmptyState
                icon={<MessageSquareHeart className="h-6 w-6" />}
                title="No feedback submitted yet"
                description="Share your first rating or suggestion above — it will appear here with admin replies."
              />
            ) : (
              <div className="space-y-3">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            item.status === "resolved"
                              ? "success"
                              : item.status === "in_progress"
                              ? "warning"
                              : item.status === "dismissed"
                              ? "neutral"
                              : "accent"
                          }
                        >
                          {item.status.replace("_", " ")}
                        </Badge>
                        <Badge variant="neutral">{item.issue_type.replace("_", " ")}</Badge>
                      </div>
                      <span className="text-xs text-stone-500">
                        {formatDateTime(item.created_at)}
                      </span>
                    </div>
                    <h4 className="font-semibold text-[#F5F5F0]">{item.subject}</h4>
                    <p className="whitespace-pre-line text-xs text-stone-300">
                      {item.description}
                    </p>
                    {item.admin_notes && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-200">
                        <strong className="text-emerald-300">Admin Reply:</strong> {item.admin_notes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};
