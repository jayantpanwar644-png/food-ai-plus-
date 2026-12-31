import React from "react";
import { Link } from "react-router-dom";
import { Leaf, Mail, MapPin, Phone } from "lucide-react";

export const DarkFooter: React.FC = () => (
  <footer className="border-t border-white/10 bg-[#050605] text-stone-300">
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="grid gap-10 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F26B27] to-[#C84B12] text-white">
              <Leaf className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-bold text-[#F5F5F0]">
              FoodBridge <span className="text-[#F26B27]">AI</span>
            </span>
          </div>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-stone-400">
            Don&apos;t Waste Food. Bridge the Gap. Feed Lives. Connecting surplus food from hotels,
            restaurants, and events with verified NGOs through transparent AI matching.
          </p>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-widest text-stone-500">Platform</h4>
          <ul className="mt-4 space-y-2.5 text-sm text-stone-400">
            <li><Link to="/" className="hover:text-[#F26B27]">Home</Link></li>
            <li><Link to="/about" className="hover:text-[#F26B27]">About Us</Link></li>
            <li><Link to="/contact" className="hover:text-[#F26B27]">Contact</Link></li>
            <li><Link to="/register" className="hover:text-[#F26B27]">Get Started</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-widest text-stone-500">Contact</h4>
          <ul className="mt-4 space-y-2.5 text-sm text-stone-400">
            <li className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#F26B27]" />
              <span>hello@foodbridge.ai</span>
            </li>
            <li className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-[#F26B27]" />
              <span>+91 1800-555-FOOD</span>
            </li>
            <li className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#F26B27]" />
              <span>New Delhi & NCR, India</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-stone-500 sm:flex-row">
        <p>&copy; {new Date().getFullYear()} FoodBridge AI. Intelligence That Feeds Humanity.</p>
        <div className="flex gap-6">
          <Link to="/about" className="hover:text-stone-300">Food Safety Charter</Link>
          <Link to="/contact" className="hover:text-stone-300">Support</Link>
        </div>
      </div>
    </div>
  </footer>
);
