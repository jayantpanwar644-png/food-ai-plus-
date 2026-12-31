import React, { useState } from "react";
import { CheckCircle2, Mail, MapPin, Phone } from "lucide-react";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FormField, Input, Textarea } from "@/components/ui/Input";
import { extractErrorMessage } from "@/lib/utils";
import { issuesApi } from "@/services/api";

export const ContactPage: React.FC = () => {
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await issuesApi.submit({
        reporter_name: name,
        reporter_email: email,
        issue_type: "contact_inquiry",
        subject: `Contact Inquiry from ${name}`,
        description: message,
        priority: "medium",
      });
      setSubmitted(true);
    } catch (err) {
      setError(extractErrorMessage(err, "Unable to send your message right now."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080908] text-[#F5F5F0]">
      <CinematicNavbar />
      <main className="mx-auto max-w-5xl px-4 pb-20 pt-28 sm:px-6 sm:pt-32 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">Get in Touch</p>
            <h1 className="mt-2 font-display text-4xl font-bold text-[#F5F5F0]">Contact FoodBridge AI</h1>
            <p className="mt-3 text-sm leading-relaxed text-stone-400">
              Partner with us to onboard your hotel chain, catering group, city municipal kitchen,
              or charitable NGO network.
            </p>

            <div className="mt-8 space-y-4 text-sm">
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#101210] p-4">
                <Mail className="h-5 w-5 text-[#F26B27]" />
                <div>
                  <p className="text-xs text-stone-500">Email</p>
                  <p className="font-semibold text-[#F5F5F0]">hello@foodbridge.ai</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#101210] p-4">
                <Phone className="h-5 w-5 text-emerald-400" />
                <div>
                  <p className="text-xs text-stone-500">24/7 Dispatch Desk</p>
                  <p className="font-semibold text-[#F5F5F0]">+91 1800-555-FOOD</p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#101210] p-4">
                <MapPin className="h-5 w-5 text-[#F26B27]" />
                <div>
                  <p className="text-xs text-stone-500">Operations Hub</p>
                  <p className="font-semibold text-[#F5F5F0]">Connaught Place, New Delhi, India</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <Card>
              <CardContent className="p-6 sm:p-8">
                {submitted ? (
                  <div className="py-10 text-center">
                    <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
                    <h2 className="mt-4 font-display text-2xl font-bold text-[#F5F5F0]">Message Received</h2>
                    <p className="mt-2 text-sm text-stone-400">
                      Thank you, {name}. Our coordination team will respond to {email} shortly.
                    </p>
                    <Button
                      className="mt-6"
                      variant="outline"
                      onClick={() => {
                        setSubmitted(false);
                        setName("");
                        setEmail("");
                        setMessage("");
                      }}
                    >
                      Send Another Inquiry
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {error && (
                      <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-xs font-medium text-red-300">
                        {error}
                      </div>
                    )}
                    <FormField label="Your Name">
                      <Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your full name" />
                    </FormField>
                    <FormField label="Email Address">
                      <Input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email address"
                      />
                    </FormField>
                    <FormField label="Message">
                      <Textarea
                        rows={5}
                        required
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Tell us about your organization or food rescue needs..."
                      />
                    </FormField>
                    <Button type="submit" loading={loading} size="lg" className="w-full">Send Message</Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
      <DarkFooter />
    </div>
  );
};
