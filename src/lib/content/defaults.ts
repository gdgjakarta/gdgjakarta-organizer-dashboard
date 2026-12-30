import type {
  AttendeeCompaniesContent,
  BrandGuidelinesContent,
  CapturedMomentsContent,
  DocumentationGuidelineContent,
  DocumentationPhotoCategoryOption,
  FaqContent,
  FeaturedEventContent,
  PartnershipContent,
  PaymentPolicyContent,
} from "./types";

export const DEFAULT_FAQ_CONTENT: FaqContent = {
  header: {
    badge: "GDG Jakarta Community Help Center",
    title: "Frequently Asked Questions",
    description:
      "Everything you need to know about our events, commitment fees, ticket reservations, merchandise distribution, and community guidelines.",
  },
  notice: {
    enabled: true,
    title: "Crucial Payment Notice",
    description:
      "All official payment requests and ticket instructions will ONLY come from verified emails: info@gdgjakarta.org or info@gdgjakarta.com. Please read our Payment Policy for complete rules on commitment fees and merchandise.",
    verifiedEmails: ["info@gdgjakarta.org", "info@gdgjakarta.com"],
    policyUrl: "/payment-policy",
    policyLinkText: "Payment Policy",
  },
  categories: [
    { key: "all", label: "All Questions", iconName: "HelpCircle" },
    { key: "commitment", label: "Commitment Fee", iconName: "Banknote" },
    { key: "merchandise", label: "Merchandise", iconName: "Package" },
    { key: "security", label: "Security & Fraud", iconName: "ShieldAlert" },
    { key: "registration", label: "Registration", iconName: "CheckCircle2" },
    { key: "general", label: "General", iconName: "HelpCircle" },
  ],
  items: [
    {
      id: "commitment-fee-reason",
      category: "commitment",
      categoryLabel: "Commitment Fee",
      question: "Why does GDG Jakarta require a commitment fee for events?",
      answer:
        "Spots for GDG Jakarta events are strictly limited and allocated on a first-come, first-served basis. In past free events, we observed high no-show rates where attendees registered but didn't show up, preventing eager waitlisted developers from attending.\n\nThe commitment fee guarantees that reserved seats are occupied by genuine attendees, respecting the venue capacity and the time our volunteer organizers invest in logistics.",
      order: 1,
      isActive: true,
    },
    {
      id: "commitment-fee-refund",
      category: "commitment",
      categoryLabel: "Commitment Fee",
      question: "How and when do I get my commitment fee refunded?",
      answer:
        "Your commitment fee is fully returned to you in cash on the day of the event upon your physical attendance and check-in at the registration desk.\n\nSimply present your event ticket or QR code to our registration volunteers. Once your check-in is verified, your commitment fee will be handed back to you in full cash.",
      order: 2,
      isActive: true,
    },
    {
      id: "commitment-fee-absence",
      category: "commitment",
      categoryLabel: "Commitment Fee",
      question: "What happens to my commitment fee if I cannot attend the event?",
      answer:
        "If you are unable to attend, the commitment fee will be strictly forfeited.\n\nForfeited fees cannot be refunded under any circumstances. They are used as a financial guarantee to cover the non-refundable venue rental, audiovisual equipment, and catering deposits committed for your reserved seat.",
      order: 3,
      isActive: true,
    },
    {
      id: "commitment-fee-transfer",
      category: "commitment",
      categoryLabel: "Commitment Fee",
      question: "Can I transfer my RSVP and commitment fee to a friend or colleague?",
      answer:
        "By default, event reservations and commitment fees are non-transferable unless Ticket Transfer is explicitly enabled on the event.\n\nIf the event has Ticket Transfer enabled by the organizers, confirmed or paid attendees who have not checked in can transfer their ticket in-app via My Events → Transfer Ticket before the transfer cutoff deadline. Both you and the recipient must sign an electronic Ticket Transfer Acknowledgement document.\n\nIf self-service Ticket Transfer is not enabled for an event and you have an urgent emergency, contact us at least 48 hours prior to the event at info@gdgjakarta.org with your registration details and your proxy's information for organizer consideration.",
      order: 4,
      isActive: true,
    },
    {
      id: "merch-announcements",
      category: "merchandise",
      categoryLabel: "Merchandise",
      question: "Where are merchandise and paid event tickets announced?",
      answer:
        "All sales for official merchandise (t-shirts, jackets, stickers, badges) and paid event access passes will be announced through our official Instagram account: @gdgjakarta.\n\nFollow our Instagram and turn on post notifications so you don't miss exclusive community merchandise drops.",
      order: 5,
      isActive: true,
    },
    {
      id: "merch-collection",
      category: "merchandise",
      categoryLabel: "Merchandise",
      question: "How and when do I collect my purchased merchandise?",
      answer:
        "Merchandise will be distributed on-site on the day of the designated event.\n\nWhen you arrive at the venue, visit the official GDG Jakarta Swag Counter and present your purchase confirmation email or receipt from our verified email address.",
      order: 6,
      isActive: true,
    },
    {
      id: "merch-no-refund-delivery",
      category: "merchandise",
      categoryLabel: "Merchandise",
      question: "Can I request a refund or postal delivery if I cannot attend the event to collect my merchandise?",
      answer:
        "No, unless explicitly stated on a specific event registration page.\n\nBy default, GDG Jakarta is a community-run chapter and does not operate postal shipping or home delivery logistics. If you purchase merchandise, please ensure you or someone authorized can attend in person to collect it.\n\nHowever, when explicitly stated on a specific event registration page, a merchandise refund or courier delivery may be available with a valid and concrete reasonable reason for being unable to attend (you will need to cover the delivery cost if you are unable to attend the event).",
      order: 7,
      isActive: true,
    },
    {
      id: "security-verify-payments",
      category: "security",
      categoryLabel: "Security & Fraud",
      question: "How do I verify that a payment request or email is genuinely from GDG Jakarta?",
      answer:
        "CRUCIAL RULE: All official payment requests from GDG Jakarta will ONLY come from our verified email addresses:\n• info@gdgjakarta.org\n• info@gdgjakarta.com\n\nAny payment request originating from free Gmail accounts, WhatsApp messages, Telegram groups, or Instagram DMs is fraudulent and invalid. We will never ask you to transfer funds to personal unverified accounts.",
      order: 8,
      isActive: true,
    },
    {
      id: "security-suspicious-request",
      category: "security",
      categoryLabel: "Security & Fraud",
      question: "What should I do if I receive a suspicious message or payment request?",
      answer:
        "If you are ever in doubt or receive a suspicious request, do NOT send any funds or click suspicious links. Contact us immediately for clarification through our verified channels:\n• Email: info@gdgjakarta.org\n• Instagram DM: @gdgjakarta",
      order: 9,
      isActive: true,
    },
    {
      id: "official-channels",
      category: "security",
      categoryLabel: "Official Channels",
      question: "What are the official communication channels of GDG Jakarta?",
      answer:
        "All official information and communication from GDG Jakarta will come from our verified platforms only:\n• Email: info@gdgjakarta.org or info@gdgjakarta.com\n• Instagram: @gdgjakarta\n• Official Bevy Chapter: gdg.community.dev/gdg-jakarta",
      order: 10,
      isActive: true,
    },
    {
      id: "registration-how-to-rsvp",
      category: "registration",
      categoryLabel: "Registration",
      question: "How do I register for GDG Jakarta events?",
      answer:
        "You can browse upcoming events on our Events Directory or directly on the Google Developer Groups Bevy platform.\n\nClick on any event to see venue details, agenda, and speakers. Sign in with your Google account to RSVP. If a commitment fee is required, instructions will be sent to your registered email from info@gdgjakarta.org.",
      order: 11,
      isActive: true,
    },
    {
      id: "registration-qr-ticket",
      category: "registration",
      categoryLabel: "Registration",
      question: "Do I need a ticket or QR code to check in at the venue?",
      answer:
        "Yes. Once your registration is confirmed, your digital ticket with a unique check-in QR code will be available under your Member Dashboard in the 'My Events' tab, and also sent to your email.\n\nPlease keep the QR code ready on your phone or printed out for our volunteers to scan at the entrance door.",
      order: 12,
      isActive: true,
    },
    {
      id: "registration-ticket-transfer",
      category: "registration",
      categoryLabel: "Registration",
      question: "How does the Ticket Transfer with Signed Acknowledgement process work?",
      answer:
        "When an event has Ticket Transfer enabled by GDG Jakarta organizers, eligible attendees can transfer their ticket to another person through a verified, dual-signed flow:\n• Eligibility: Available only on events with Ticket Transfer enabled, before the transfer cutoff deadline, for confirmed or paid tickets that have not been checked in (and have no pending refund). Each ticket can only be transferred once.\n• Step 1 — Initiate (Giver): Open My Events in your Member Dashboard, click Transfer Ticket on your eligible registration, enter the recipient's full name and email, review the acknowledgement terms, and draw or type your e-signature.\n• Step 2 — Claim & Sign (Receiver): The recipient opens the secure invite link sent to their email, signs in with Google using the matching recipient email, completes any required attendee and accessibility fields, accepts the terms, and adds their e-signature.\n• Step 3 — Approval & Completion: Depending on the event settings, the transfer completes automatically or after organizer review. Once completed, the original ticket and QR code are permanently invalidated, a new ticket and QR code are issued to the recipient, and a cryptographically signed Ticket Transfer Acknowledgement PDF is archived and emailed to both parties (verifiable via the QR code on the PDF).",
      order: 13,
      isActive: true,
    },
    {
      id: "general-who-can-join",
      category: "general",
      categoryLabel: "General",
      question: "Who can attend GDG Jakarta events?",
      answer:
        "Everyone interested in technology is welcome! GDG Jakarta is an inclusive developer community open to software engineers, students, designers, data scientists, product managers, and tech hobbyists regardless of background or experience level.\n\nAll participants are expected to adhere to the official Google Community Guidelines.",
      order: 14,
      isActive: true,
    },
    {
      id: "general-speaker-volunteer",
      category: "general",
      categoryLabel: "General",
      question: "How can I become a speaker or volunteer for GDG Jakarta?",
      answer:
        "We are always looking for passionate speakers to share knowledge and volunteers to help make our events successful!\n\nWe regularly post Call for Speakers (CFS) and Call for Volunteers (CFV) links on our Instagram @gdgjakarta. You can also email your proposal directly to info@gdgjakarta.org.",
      order: 15,
      isActive: true,
    },
  ],
  contact: {
    title: "Still have questions or doubts?",
    description:
      "Can't find what you are looking for, or received a suspicious message? Our volunteer organizer team is ready to assist you.",
    email: "info@gdgjakarta.org",
    instagram: "@gdgjakarta",
  },
};

export const DEFAULT_PARTNERSHIP_CONTENT: PartnershipContent = {
  hero: {
    badge: "Brand Collaboration & Sponsorship",
    title: "Where AI Builders Come Together",
    description:
      "Connect your brand with over 15,600+ passionate software engineers, tech leads, system architects, and AI builders in Jakarta. Elevate your technology, launch new APIs, hire senior engineering talent, and build authentic developer trust.",
    contactEmail: "hello@gdgjakarta.org",
    proposalDeckUrl: "https://drive.google.com/file/d/16ckV0DMGfGw21bqiHCcA9rwkrhmd1hAt/view?usp=sharing",
    stats: [
      { id: "stat-1", label: "Community Members", value: "15.6K+", autoSyncMetric: "members" },
      { id: "stat-3", label: "Community Activities", value: "133+", autoSyncMetric: "events" },
      { id: "stat-5", label: "Organizers & Core Team", value: "11+", autoSyncMetric: "team" },
      { id: "stat-4", label: "Speakers & Mentors", value: "80+", autoSyncMetric: "none" },
    ],
  },
  whyUs: [
    {
      id: "why-1",
      iconName: "Compass",
      title: "At the Center of Indonesia's Tech Capital",
      badge: "Direct Reach",
      description:
        "Jakarta is the vibrant heartbeat of Southeast Asian tech. Partnering with GDG Jakarta connects your brand directly with 15.6K+ developers, tech leads, system architects, and startup founders actively building Indonesia's digital products.",
      actionText: "Explore Community Reach",
      actionUrl: "#tiers",
    },
    {
      id: "why-2",
      iconName: "Lightbulb",
      title: "Turning Executors into High-Judgment Builders",
      badge: "Beyond AI Hype",
      description:
        "We move beyond passive prompt tutorials. GDG Jakarta provides an authentic technical platform focused on architectural judgment, code quality, engineering trade-offs, and scaling systems in an AI-first era.",
      actionText: "View Conference Sessions",
      actionUrl: "#featured-event",
    },
    {
      id: "why-3",
      iconName: "Zap",
      title: "Hands-on Sandboxes & Real Production Adoption",
      badge: "Real Adoption",
      description:
        "Move beyond passive marketing. Our collaboration formats include silent headphone codelabs, live architecture teardowns, gamified venue challenges, and production deployment tracks that drive actual tool adoption.",
      actionText: "See Collaboration Formats",
      actionUrl: "#formats",
    },
    {
      id: "why-4",
      iconName: "Users",
      title: "Senior Engineering & Builder Talent Pipeline",
      badge: "Talent Pipeline",
      description:
        "With 53.6% engineering density and a core focus on practitioners with >2 years of experience, connect directly with senior software engineers, system architects, and engineering managers ready for complex challenges.",
      actionText: "Explore Talent Activations",
      actionUrl: "#deliverables",
    },
    {
      id: "why-5",
      iconName: "Award",
      title: "Global GDG Ecosystem Standard",
      badge: "High Standard",
      description:
        "As an official Google Developer Group chapter, we uphold world-class event production standards, transparent communication, vetted code-of-conduct compliance, and seamless execution with sponsor partners.",
      actionText: "View Chapter Trust & Sponsors",
      actionUrl: "#sponsors",
    },
    {
      id: "why-6",
      iconName: "HeartHandshake",
      title: "Tailored to Your Strategic Milestones",
      badge: "Custom Activations",
      description:
        "Whether your goal is developer signups for an API, cloud infrastructure adoption, employer branding, or interactive booth activations, we craft partnership packages to maximize your specific ROI.",
      actionText: "Request Custom Proposal",
      actionUrl: "#inquiry",
    },
  ],
  devfest: {
    eventId: "",
    badge: "",
    title: "",
    description: "",
    highlights: [],
    tracks: [],
  },
  formats: [
    {
      id: "fmt-1",
      iconName: "Rocket",
      title: "Main Stage Conference",
      tag: "Inspiring AI Builders",
      description:
        "Central learning experience where industry leaders, practitioners, and innovators share how products are built, systems are secured, and businesses are scaled in the AI era.",
      deliverables: [
        "Mainstage opening keynote address & executive panel discussions",
        "Technical deep dives on AI behavior, reasoning, and system architecture",
        "Executive panels on how organizations adopt AI responsibly",
        "Interactive Q&A and community audience engagement",
      ],
    },
    {
      id: "fmt-2",
      iconName: "Laptop",
      title: "Focused Silent Workshops",
      tag: "Learn by Building",
      description:
        "Transforms learning into an immersive headphone-based environment with 30–40 participants per session, guided coding, and dedicated technical facilitators.",
      deliverables: [
        "Exclusive headphone-based immersive lab room (30–40 seats)",
        "Dedicated facilitators providing on-site technical support",
        "Live coding with guided production-ready exercises",
        "Official Certificate of Participation upon completion",
      ],
    },
    {
      id: "fmt-3",
      iconName: "Presentation",
      title: "Mini Talks & Lightning Sessions",
      tag: "Bite-Sized Insights",
      description:
        "Short, engaging 10–15 minute presentations introducing emerging ideas, CFP-driven community stories, and approachable technical lessons located within the public event space.",
      deliverables: [
        "10–15 minute lightning sessions on emerging technical & career topics",
        "Community CFP-driven speakers and partner showcase slots",
        "Open audience flow within the main exhibition area",
        "High-engagement accessible format for spontaneous discussions",
      ],
    },
    {
      id: "fmt-4",
      iconName: "Users",
      title: "Thematic Networking Spot",
      tag: "Conversations into Connections",
      description:
        "A dedicated networking space powered by rotating digital signage discussion prompts on TV screens that evolve throughout the day to foster peer learning and cross-functional collaboration.",
      deliverables: [
        "Guided conversation prompts displayed on TV digital signage",
        "Open networking area for attendees, speakers, and partner teams",
        "Cross-functional matchmaking (Engineering, Product, Founders)",
        "Meaningful professional connections beyond traditional mingling",
      ],
    },
    {
      id: "fmt-5",
      iconName: "Terminal",
      title: "Road to DevFest Workshop Series",
      tag: "Pre-Event Build Track",
      description:
        "A chain of 3–4 intensive workshop sessions (100 participants/session) in October 2026 guiding builder teams through conceptualizing, building, shipping to production, and pitching to tech recruiters.",
      deliverables: [
        "4-stage path: Conceptualizing, Building, Ship to Prod, Pitch Perfect",
        "Required deliverables: Live deployed URL/APK, GitHub repo & Architecture brief",
        "Direct talent pipeline & insights from leading tech recruiters",
        "Hands-on mentorship from Google Developer Experts (GDEs)",
      ],
    },
    {
      id: "fmt-6",
      iconName: "Flame",
      title: "Gamified Venue Activations & Quizzes",
      tag: "Meaningful Experiences",
      description:
        "An event-wide engagement program that encourages attendees to explore every corner of the venue while interacting with both the community and partner brands.",
      deliverables: [
        "Venue-wide QR Code Hunt and interactive missions",
        "Partner product trivia & technical algorithmic quizzes",
        "Mission cards, sticker collection challenges & passport stamps",
        "Point-based rewards redeemable for exclusive merchandise and prizes",
      ],
    },
  ],
  benefits: [
    {
      id: "ben-1",
      iconName: "MonitorCheck",
      title: "Brand-Led Activations & Interactive Showcases",
      category: "Developer Acquisition",
      points: [
        "Dedicated brand booth space (up to 4m x 3m) in prime exhibition hall for product demos and developer conversations",
        "Opportunity to host interactive mini-games, algorithmic puzzles, AI playground sandboxes, and developer challenges",
        "Distribution of trial credits, developer onboarding vouchers, and platform documentation",
        "Immediate feedback and testing directly from practicing software engineers and tech architects",
      ],
    },
    {
      id: "ben-2",
      iconName: "Megaphone",
      title: "Stage Authority & Thought Leadership",
      category: "Brand Prominence",
      points: [
        "Main Stage titling or dedicated breakout session titling opportunities",
        "Speaking opportunities for your technical leads or engineering executives (aligned with technical criteria)",
        "Sponsor video looping (up to 2 mins) and brand promotion time on stage (up to 10 mins)",
        "Ad-libs by professional MCs during stage idle intervals (min 2 times)",
      ],
    },
    {
      id: "ben-3",
      iconName: "Briefcase",
      title: "Tech Talent & Recruitment Pipeline",
      category: "Talent Acquisition",
      points: [
        "Engage with 1,500+ attendees (53.6% engineering density, >2 YOE practitioner focus) through opt-in information gathering and permission-based talent outreach",
        "Promote engineering roles through hiring campaigns, career showcase booths, and talent lead collection with attendee consent",
        "Dedicated career lounge and internship showcase opportunities",
        "Direct engagement with student builders, senior engineers, and engineering managers",
      ],
    },
    {
      id: "ben-4",
      iconName: "Users2",
      title: "Multi-Channel Digital & Physical Visibility",
      category: "Long-Term Resonance",
      points: [
        "Giant, large, or medium brand visibility across event banners, stage backdrops, printings, and event web page",
        "Dedicated social media posts & stories on GDG Jakarta Instagram (17.5K+ followers, 73.2K+ monthly views)",
        "Prominent feature mentions in GDG Jakarta official newsletters (min 2 times)",
        "Brand merchandise placement inside attendee kits and welcome packs",
      ],
    },
  ],
  tiers: [
    {
      id: "tier-diamond",
      name: "Diamond",
      badge: "Main Stage Titling",
      popular: false,
      description:
        "Headline sponsorship featuring exclusive Main Stage titling, prime 4m x 3m booth space, brand promotion, video looping, and giant brand visibility.",
      slots: "Exclusive Headline Tier",
      highlights: [
        "Main Stage Titling",
        "Speaking Opportunities* (the title have to meet our criteria)",
        "Sponsor’s Video Looping (max 2 mins)",
        "Sponsor’s Brand Promotion (max 10 mins)",
        "Brand Booth Space (4m x 3m)",
        "Brand’s Merchandise Placement",
        "Giant Brand Visibility",
        "All Silver’s Benefits",
      ],
    },
    {
      id: "tier-platinum",
      name: "Platinum",
      badge: "Dedicated Session Titling",
      popular: true,
      description:
        "Conference partnership featuring dedicated session titling, 3m x 2m booth space, speaking opportunity, video looping, and large brand visibility.",
      slots: "Limited Slots",
      highlights: [
        "Dedicated Session Titling",
        "Speaking Opportunities* (the title have to meet our criteria)",
        "Sponsor’s Video Looping (max 2 mins)",
        "Brand Booth Space (3m x 2m)",
        "Brand’s Merchandise Placement",
        "Large Brand Visibility",
        "All Silver’s Benefits",
      ],
    },
    {
      id: "tier-gold",
      name: "Gold",
      badge: "Interactive Demo",
      popular: false,
      description:
        "Interactive partnership featuring a 2m x 2m demo booth space, speaking opportunity, merchandise placement, and medium brand visibility.",
      slots: "Limited Slots",
      highlights: [
        "Speaking Opportunities * (the title have to meet our criteria)",
        "Brand Booth Space (2m x 2m)",
        "Brand’s Merchandise Placement",
        "Medium Brand Visibility",
        "All Silver’s Benefits",
      ],
    },
    {
      id: "tier-silver",
      name: "Silver",
      badge: "Brand Visibility",
      popular: false,
      description:
        "Core brand visibility tier featuring merchandise placement, MC ad-libs in idle sessions, dedicated social media content, and newsletter inclusions.",
      slots: "Available",
      highlights: [
        "Brand’s Merchandise Placement",
        "Small Brand Visibility",
        "Ad-Libs in every idle (min 2 times)",
        "Dedicated Social Media Content (in our Instagram’s post & stories)",
        "GDG Jakarta’s Newsletter (min 2 times)",
      ],
    },
  ],
  faqs: [
    {
      id: "sp-faq-1",
      question: "When and where will {{event:title}} take place?",
      answer:
        "{{event:title}} is scheduled for {{event:date}}, from {{event:hours}} at {{event:venue}}. The conference is expected to bring together {{event:capacity}} participants, with venue entrance and event merchandise included for in-person attendees.",
    },
    {
      id: "sp-faq-2",
      question: "What is Road to {{event:title}} and how can brands participate?",
      answer:
        "Road to {{event:title}} is a multi-stage technical workshop series leading up to the main conference. The program guides builder teams from conceptualizing to shipping live to production and pitching to tech talent recruiters. Partners can co-host workshop sessions, provide cloud/API credits, or participate as talent mentors.",
    },
    {
      id: "sp-faq-3",
      question: "What are the requirements for speaking opportunities in Diamond, Platinum, and Gold tiers?",
      answer:
        "Speaking slots must align with GDG Jakarta's technical criteria. Rather than promotional sales pitches, sessions focus on architectural judgment, production challenges, code quality, engineering trade-offs, and practical lessons in building and scaling technology in an AI-first era.",
    },
    {
      id: "sp-faq-4",
      question: "How do we receive the full {{event:title}} sponsorship proposal deck?",
      answer:
        "Simply send an email to hello@gdgjakarta.org or submit the quick inquiry form on this page. Our partnership team will respond within 24–48 hours with our complete deck, floor plan, and activation details.",
    },
    {
      id: "sp-faq-5",
      question: "Can we collaborate on custom developer activations or workshops?",
      answer:
        "Yes! We welcome custom collaborations such as co-hosting technical workshops, branded hackathons, and interactive demo sandboxes. Reach out to our team to discuss customized activations.",
    },
    {
      id: "sp-faq-6",
      question: "Can you provide official invoices and receipts for corporate compliance?",
      answer:
        "Yes, GDG Jakarta provides complete corporate paperwork, partnership agreements, itemized receipts, and tax documentation necessary for your legal, finance, and procurement departments.",
    },
  ],
  contact: {
    heading: "Interested to Collaborate with Us?",
    subheading:
      "Let’s elevate the community together. Connect with our partnership team to explore tailored opportunities for DevFest Jakarta 2026.",
    contactEmail: "hello@gdgjakarta.org",
    instagramUrl: "https://instagram.com/gdgjakarta",
    interestOptions: [
      "DevFest Jakarta 2026 - Diamond",
      "DevFest Jakarta 2026 - Platinum",
      "DevFest Jakarta 2026 - Gold",
      "DevFest Jakarta 2026 - Silver",
      "Road to DevFest Workshop Series Co-Host",
      "Brand-Led Interactive Activation or Booth",
      "Custom Bespoke Collaboration",
    ],
  },
  experience: {
    visible: true,
    eyebrow: "The Event Experience",
    heading: "A Full Day to Learn, Share & Connect",
    description:
      "An engaging program for developers, AI builders, and tech enthusiasts—built around practical knowledge, hands-on sessions, and meaningful community connection.",
    formats: [
      { id: "exp-fmt-keynotes", iconName: "Mic", label: "Keynotes", tag: "Main Stage" },
      { id: "exp-fmt-workshops", iconName: "Wrench", label: "Workshops", tag: "Hands-On" },
      { id: "exp-fmt-lightning", iconName: "Megaphone", label: "Lightning Talks", tag: "Fast-Paced" },
      { id: "exp-fmt-panels", iconName: "Users", label: "Panel Discussions", tag: "Live Q&A" },
      { id: "exp-fmt-tech-talks", iconName: "Presentation", label: "Tech/Product Talks", tag: "Deep Dive" },
      { id: "exp-fmt-exhibition", iconName: "Store", label: "Exhibition", tag: "Booth Hall" },
    ],
    photos: [
      {
        id: "exp-photo-keynotes",
        label: "Keynotes",
        imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05018.jpg",
        alt: "Keynote speaker presenting on the GDG Jakarta main stage",
      },
      {
        id: "exp-photo-tech-talks",
        label: "Tech/Product Talks",
        imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc09857.jpg",
        alt: "Speaker delivering a technical talk at GDG Jakarta",
      },
      {
        id: "exp-photo-workshops",
        label: "Workshops",
        imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc09806.jpg",
        alt: "Facilitator guiding developers during a hands-on workshop",
      },
      {
        id: "exp-photo-booths",
        label: "Sponsor Booths",
        imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04840.jpg",
        alt: "Attendees exploring partner booths and the main venue hall",
      },
      {
        id: "exp-photo-networking",
        label: "Networking",
        imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04898.jpg",
        alt: "Speaker and Attendees connecting and networking between sessions",
      },
    ],
  },
  brandVisibility: {
    visible: true,
    eyebrow: "Where your brand meets Jakarta's tech community",
    heading: "Where your brand",
    headingAccent: "appears.",
    description: "Bring your brand into the places attendees see, learn, and connect throughout GDG Jakarta events.",
    groups: [
      {
        id: "bv-stage",
        iconName: "Megaphone",
        title: "Stage & venue",
        items: ["Main stage backdrop & screens", "Venue banners & signage", "Official event T-shirt"],
      },
      {
        id: "bv-digital",
        iconName: "MonitorPlay",
        title: "Digital & content",
        items: [
          "Event publications & newsletters",
          "Dedicated social content",
          "On-demand session recordings",
          "Live stream overlays",
        ],
      },
    ],
    photos: [
      {
        id: "bv-photo-stage",
        label: "Main stage screen",
        imageUrl: "",
        alt: "Sponsor logo displayed on the main event stage screen",
      },
      {
        id: "bv-photo-tshirt",
        label: "Event T-Shirt",
        imageUrl: "",
        alt: "Sponsor logo printed on the official event T-shirt",
      },
      {
        id: "bv-photo-booth",
        label: "Booth Space",
        imageUrl: "",
        alt: "Partner booth space engaging with developers at the venue",
      },
    ],
  },
};

export const DEFAULT_FEATURED_EVENT_CONTENT: FeaturedEventContent = {
  enabled: true,
  badge: "Flagship Gathering",
  title: "DevFest Jakarta 2026",
  description:
    "Join Google Developer Group (GDG) Jakarta for the largest annual community developer conference in Indonesia, featuring keynotes, hands-on workshops, and tech breakouts.",
  dateString: "Saturday, Nov 14, 2026 • 09:00 WIB",
  location: "Auditorium Google Indonesia, Jakarta",
  ctaText: "RSVP & Get Tickets",
  ctaUrl: "/events",
  secondaryCtaText: "Browse All Gatherings",
  secondaryCtaUrl: "/events",
  videoSourceType: "url",
  videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
  videoPosterUrl: "",
  autoplay: true,
  muted: true,
  loop: true,
  showControls: true,
};

export const DEFAULT_PAYMENT_POLICY_CONTENT: PaymentPolicyContent = {
  header: {
    badge: "Official GDG Jakarta Guidelines",
    title: "Payment Policy",
    description:
      "Official guidance regarding event commitment fees, ticket reservations, merchandise distribution, and fraud prevention.",
  },
  notice: {
    enabled: true,
    title: "Crucial: Official Payment Verification",
    description:
      "All official payment requests from GDG Jakarta will ONLY originate from our verified emails (info@gdgjakarta.org or info@gdgjakarta.com). Any payment request originating from other email domains, WhatsApp numbers, Telegram accounts, or direct messages is invalid, unauthorized, and not from GDG Jakarta.",
    verifiedEmails: ["info@gdgjakarta.org", "info@gdgjakarta.com"],
  },
  sections: [
    {
      id: "section-1",
      order: 1,
      title: "Introduction",
      body: "Google Developer Group (GDG) Jakarta is a community-driven group aimed at learning, sharing, and connecting around Google technologies and developer tools. While many of our community gatherings, study jams, and meetups are free of charge, certain flagship conferences or specialized workshops may require a nominal commitment fee or ticket payment. This policy document explains our standards, payment mechanisms, merchandise terms, and verification procedures to ensure attendee safety and transparency.",
      bullets: [],
      isActive: true,
    },
    {
      id: "section-2",
      order: 2,
      title: "Commitment Fee & Ticket Payments",
      body: "GDG Jakarta organizes events with limited seat allocations. In high-demand scenarios, we implement a commitment fee model.",
      bullets: [
        "**Purpose of Commitment Fee**: High RSVP no-show rates prevent truly interested developers from attending. A nominal commitment fee acts as a show-up guarantee, ensuring dedicated participants secure their physical seats.",
        "**Official Ticketing Platform**: Official ticket registrations and payment checkouts are exclusively managed through the official GDG Jakarta portal or verified Google Bevy chapter platform (gdg.community.dev/gdg-jakarta) with authorized payment gateway integration.",
        "**Non-Refundable Policy**: Unless explicitly stated on a specific event registration page or in the case of event cancellation initiated by GDG Jakarta, all commitment fees and ticket purchases are non-refundable once approved and processed.",
        "**Ticket Transfers**: Tickets and registered badges are personal to the registrant and may not be sold, resold, or auctioned. Transfers to another individual are only permitted on events where official in-app Ticket Transfer is enabled (completed with a dual-signed Acknowledgement Document via gdgjakarta.com) or with explicit written authorization from GDG Jakarta organizers.",
      ],
      callout: {
        type: "warning",
        title: "Important Note on No-Shows",
        message:
          "Attendees who pay a commitment fee but fail to show up or check in before the final registration window without prior written notice forfeit their reservation and any associated souvenir merchandise.",
      },
      isActive: true,
    },
    {
      id: "section-3",
      order: 3,
      title: "Event Merchandises & Souvenirs",
      body: "From time to time, GDG Jakarta offers exclusive community merchandise (t-shirts, stickers, lanyard badges, hoodies, or swags).",
      bullets: [
        "**Attendee Giveaways & Swags**: Merchandise included with event tickets is distributed on-site during check-in or specific event sessions. Organizers do not ship unclaimed event swags unless explicitly agreed in writing.",
        "**Official Pre-Orders & Community Sales**: When official merchandise is offered for pre-order or direct sale, it is announced exclusively through our verified Instagram account (@gdgjakarta) or official email blasts.",
        "**No Unofficial Resellers**: GDG Jakarta has not authorized any third-party online shop, e-commerce store, personal seller, or agent to resell our official merchandise. Purchases from unauthorized channels risk being counterfeit or fraudulent.",
        "**Defective Merchandise**: If an item received has manufacturing defects, report it to the event help desk on the same day or email info@gdgjakarta.org within 48 hours with photographic evidence for an exchange.",
      ],
      callout: {
        type: "destructive",
        title: "Beware of Unofficial Merchandise Vendors",
        message:
          "GDG Jakarta never asks members to transfer money to personal bank accounts for merchandise pre-orders via direct messages or chat groups. Always verify payment instructions on our verified domain.",
      },
      isActive: true,
    },
    {
      id: "section-4",
      order: 4,
      title: "Anti-Fraud & Payment Security Rules",
      body: "Please stay vigilant against scams, fraudulent impersonations, and social engineering attempts.",
      bullets: [
        "**Never Transfer to Personal Accounts**: GDG Jakarta will NEVER instruct you to transfer money to an individual's personal bank account, personal e-wallet (GoPay, OVO, Dana), or cryptocurrency address.",
        "**Always Verify Sender Email**: Verify that emails originate from @gdgjakarta.org or @gdgjakarta.com. Be cautious of spoofed sender names with suspicious header addresses (e.g., gdgjakarta.event@gmail.com is NOT an official GDG Jakarta email).",
        "**Payment Confirmation**: Official payments receive an automated confirmation email with a unique Bevy ticket code and invoice record. Retain this confirmation for check-in on event day.",
        "**Report Suspicious Activity**: If you encounter suspicious accounts soliciting funds on behalf of GDG Jakarta, report them immediately to info@gdgjakarta.org.",
      ],
      isActive: true,
    },
  ],
  channels: [
    {
      id: "chan-emails",
      title: "Official Emails",
      description: "Primary for ticket and payment communications:",
      iconName: "Mail",
      links: [
        { label: "info@gdgjakarta.org", url: "mailto:info@gdgjakarta.org" },
        { label: "info@gdgjakarta.com", url: "mailto:info@gdgjakarta.com" },
      ],
    },
    {
      id: "chan-instagram",
      title: "Instagram",
      description: "Official announcements, merchandise drops, and updates:",
      iconName: "Instagram",
      links: [{ label: "@gdgjakarta", url: "https://instagram.com/gdgjakarta", isExternal: true }],
    },
    {
      id: "chan-bevy",
      title: "Bevy Community Profile",
      description: "Official Google Developer Groups chapter portal:",
      iconName: "ShieldCheck",
      links: [
        {
          label: "gdg.community.dev/gdg-jakarta",
          url: "https://gdg.community.dev/gdg-jakarta/",
          isExternal: true,
        },
      ],
    },
  ],
  contact: {
    title: "Questions or Doubts?",
    description:
      "If you are ever in doubt or receive any suspicious payment request or communication claiming to represent GDG Jakarta, please do not hesitate to contact us for immediate verification before taking any action.",
    email: "info@gdgjakarta.org",
    instagram: "https://instagram.com/gdgjakarta",
  },
};

export const DEFAULT_DOCUMENTATION_PHOTO_CATEGORIES: DocumentationPhotoCategoryOption[] = [
  { value: "speaker", label: "Speaker" },
  { value: "audience-ambience", label: "Audience Ambience" },
  { value: "facilitator-interaction", label: "Facilitator & Audience Interaction" },
  { value: "audience-photos", label: "Audience Photos" },
];

export const DEFAULT_DOCUMENTATION_GUIDELINE_CONTENT: DocumentationGuidelineContent = {
  header: {
    badge: "Vendor & Crew Brief",
    title: "Documentation Guideline",
    description:
      "Official photo and video documentation standards for Google Developer Group (GDG) Jakarta events. Please review this brief before event day to ensure consistent framing, rapid post-event highlights, and clean Google Drive delivery.",
    lastUpdatedNote: "Mandatory brief for all GDG Jakarta photographers, videographers, and documentation volunteers.",
  },
  preEventPlanning: {
    title: "Pre-Event Shot Planning",
    subtitle: "Quality over quantity — plan your coverage before stepping into the venue.",
    summary:
      "Review the event rundown, speaker lineup, stage lighting, and venue floor plan before event day. Intentional, well-composed shots beat thousands of uncurated frames.",
    tips: [
      {
        id: "tip-rundown",
        title: "Study the Rundown & Key Moments",
        description:
          "Identify opening remarks, keynote transitions, hands-on workshops, Q&A sessions, and group photo slots so you are positioned before each moment happens.",
        iconName: "CalendarClock",
        isActive: true,
      },
      {
        id: "tip-quality",
        title: "Prioritize Quality Over Quantity",
        description:
          "Shoot with intention: check horizon lines, clean backgrounds, sharp focus on faces, and balanced exposure rather than spraying continuous bursts.",
        iconName: "Focus",
        isActive: true,
      },
      {
        id: "tip-framing",
        title: "Prepare Landscape & Portrait Framing",
        description:
          "Capture both wide/landscape frames (YouTube, Bevy banners, recap decks) and vertical/portrait frames (Instagram Reels, TikTok, YouTube Shorts).",
        iconName: "Frame",
        isActive: true,
      },
      {
        id: "tip-lighting",
        title: "Scout Venue Lighting & Stage Angles",
        description:
          "Arrive early to test white balance, stage projector brightness, and audience ambient light so speaker faces stay well-lit without blowing out slides.",
        iconName: "SunMedium",
        isActive: true,
      },
    ],
  },
  drivePolicy: {
    enabled: true,
    title: "Organizer-Provided Google Drive Policy",
    badge: "Mandatory Storage Rule",
    description:
      "All raw and edited deliverables MUST be uploaded exclusively to the official Google Drive folder link provided by the GDG Jakarta organizer team. Do NOT create your own Google Drive folder or share personal cloud links.",
    doItems: [
      "Use only the official Google Drive link shared by the GDG Jakarta organizer PIC.",
      "Follow the exact Root folder tree and camera/operator subfolder naming.",
      "Upload your 10 Best Photos into the single Root/Best Photos folder as soon as possible.",
    ],
    dontItems: [
      "Do NOT create a separate Google Drive, OneDrive, or Dropbox link on your own.",
      "Do NOT rename or delete existing Root folders created by the organizer team.",
      "Do NOT upload unorganized files directly into the Root directory.",
    ],
  },
  bestPhotosSpec: {
    title: "10 Best Photos (ASAP Delivery)",
    badge: "Priority Deliverable",
    description:
      "Deliver your 10 Best Photos as soon as possible (ideally same-day or within 24 hours) into the single Best Photos folder inside Root for social media recaps and community announcements.",
    targetCount: 10,
    targetFolderName: "Best Photos",
    categories: DEFAULT_DOCUMENTATION_PHOTO_CATEGORIES,
    criteria: [
      {
        id: "criterion-speaker",
        category: "speaker",
        title: "Speaker Shots",
        description:
          "Clear, well-lit frames of speakers presenting on stage with readable context and official event branding.",
        requirements: ["Speaker Name", "Speaker Title", "Brightness", "Event Watermark"],
        minCount: 3,
        iconName: "Mic",
        isActive: true,
      },
      {
        id: "criterion-audience-ambience",
        category: "audience-ambience",
        title: "Audience Ambience",
        description:
          "Wide and medium shots showing the energy, crowd size, stage atmosphere, and engaged attendees in the venue.",
        requirements: [
          "Wide venue & stage context",
          "Engaged, attentive crowd expressions",
          "Clean framing without distracting foreground obstructions",
        ],
        minCount: 3,
        iconName: "Users",
        isActive: true,
      },
      {
        id: "criterion-facilitator-interaction",
        category: "facilitator-interaction",
        title: "Facilitator & Audience Interaction",
        description:
          "Candid moments during hands-on workshops, mentoring, or Q&A showing facilitators actively helping attendees.",
        requirements: [
          "Active 1-on-1 or small-group mentoring during workshop",
          "Visible laptop/workshop activity and natural expressions",
          "Clear subject separation",
        ],
        minCount: 2,
        iconName: "MessageSquareHandshake",
        isActive: true,
      },
      {
        id: "criterion-audience-photos",
        category: "audience-photos",
        title: "Audience Photos",
        description:
          "Portrait and candid highlights of attendees networking, asking questions, holding swag, or posing at photo spots.",
        requirements: [
          "Sharp focus on attendee expressions",
          "Natural networking, Q&A, or booth moments",
          "Balanced skin tones and clean background",
        ],
        minCount: 2,
        iconName: "Camera",
        isActive: true,
      },
    ],
  },
  examplePhotos: [
    {
      id: "example-01",
      title: "Event Stage & Venue Overview",
      caption: "Wide aerial/venue view capturing stage lighting, crowd scale, and event atmosphere.",
      category: "audience-ambience",
      categoryLabel: "Audience Ambience",
      imageUrl:
        "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dji-20261101092155-0362-d.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dji-20261101092155-0362-d.jpg",
      order: 1,
      isActive: true,
    },
    {
      id: "example-02",
      title: "Keynote Speaker on Stage",
      caption: "Well-lit speaker frame showing presenter expression, slide context, and event branding.",
      category: "speaker",
      categoryLabel: "Speaker",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc00369.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc00369.jpg",
      order: 2,
      isActive: true,
    },
    {
      id: "example-03",
      title: "Speaker Presentation & Stage Lighting",
      caption: "Balanced brightness on speaker face with clear stage context and readable framing.",
      category: "speaker",
      categoryLabel: "Speaker",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc00376.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc00376.jpg",
      order: 3,
      isActive: true,
    },
    {
      id: "example-04",
      title: "Engaged Audience Wide Shot",
      caption: "Full-room perspective highlighting attentive attendees and stage energy.",
      category: "audience-ambience",
      categoryLabel: "Audience Ambience",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04399.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc04399.jpg",
      order: 4,
      isActive: true,
    },
    {
      id: "example-05",
      title: "Workshop Facilitator Mentoring",
      caption: "Facilitator guiding an attendee during a hands-on coding session.",
      category: "facilitator-interaction",
      categoryLabel: "Facilitator & Audience Interaction",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04840.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc04840.jpg",
      order: 5,
      isActive: true,
    },
    {
      id: "example-06",
      title: "Hands-On Workshop Collaboration",
      caption: "Active 1-on-1 discussion between facilitator and participant at the workshop table.",
      category: "facilitator-interaction",
      categoryLabel: "Facilitator & Audience Interaction",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04898.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc04898.jpg",
      order: 6,
      isActive: true,
    },
    {
      id: "example-07",
      title: "Attendee Candid Portrait",
      caption: "Natural candid moment capturing attendee focus and community warmth.",
      category: "audience-photos",
      categoryLabel: "Audience Photos",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05018.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc05018.jpg",
      order: 7,
      isActive: true,
    },
    {
      id: "example-08",
      title: "Technical Talk Delivery",
      caption: "Crisp speaker shot with natural gesture, clean composition, and balanced exposure.",
      category: "speaker",
      categoryLabel: "Speaker",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05198.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc05198.jpg",
      order: 8,
      isActive: true,
    },
    {
      id: "example-09",
      title: "Community Networking Moment",
      caption: "Attendees connecting and sharing ideas between event sessions.",
      category: "audience-photos",
      categoryLabel: "Audience Photos",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05261.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc05261.jpg",
      order: 9,
      isActive: true,
    },
    {
      id: "example-10",
      title: "Session Room Ambience",
      caption: "Audience seated across the venue during a main track presentation.",
      category: "audience-ambience",
      categoryLabel: "Audience Ambience",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05406.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc05406.jpg",
      order: 10,
      isActive: true,
    },
    {
      id: "example-11",
      title: "Facilitator Assisting Participants",
      caption: "Close-up interaction showing facilitator troubleshooting alongside attendees.",
      category: "facilitator-interaction",
      categoryLabel: "Facilitator & Audience Interaction",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05495.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc05495.jpg",
      order: 11,
      isActive: true,
    },
    {
      id: "example-12",
      title: "Attendee Engagement & Q&A",
      caption: "Participant expression during interactive Q&A and community discussion.",
      category: "audience-photos",
      categoryLabel: "Audience Photos",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05631.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc05631.jpg",
      order: 12,
      isActive: true,
    },
    {
      id: "example-13",
      title: "Speaker Stage Presence",
      caption: "Clear framing suitable for speaker name, speaker title, and event watermark overlay.",
      category: "speaker",
      categoryLabel: "Speaker",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05797.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc05797.jpg",
      order: 13,
      isActive: true,
    },
    {
      id: "example-14",
      title: "Crowd Reaction & Venue Energy",
      caption: "Authentic audience reaction captured from a clean aisle perspective.",
      category: "audience-ambience",
      categoryLabel: "Audience Ambience",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc09786.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc09786.jpg",
      order: 14,
      isActive: true,
    },
    {
      id: "example-15",
      title: "Workshop Group Guidance",
      caption: "Facilitator walking attendees through lab exercises during the workshop block.",
      category: "facilitator-interaction",
      categoryLabel: "Facilitator & Audience Interaction",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc09806.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc09806.jpg",
      order: 15,
      isActive: true,
    },
    {
      id: "example-16",
      title: "Speaker Close-Up Highlight",
      caption: "Sharp portrait framing with even lighting and zero distracting background clutter.",
      category: "speaker",
      categoryLabel: "Speaker",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc09857.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc09857.jpg",
      order: 16,
      isActive: true,
    },
    {
      id: "example-17",
      title: "Attendees in Session",
      caption: "Candid attendee shot highlighting focus and community participation.",
      category: "audience-photos",
      categoryLabel: "Audience Photos",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc09895.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc09895.jpg",
      order: 17,
      isActive: true,
    },
    {
      id: "example-18",
      title: "Closing Community Atmosphere",
      caption: "Full-venue ambience shot wrapping up the event experience.",
      category: "audience-ambience",
      categoryLabel: "Audience Ambience",
      imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc09910.jpg",
      storageKey: "community-dashboard/documentation-guideline/examples/dsc09910.jpg",
      order: 18,
      isActive: true,
    },
  ],
  exampleAlbumUrl: "https://drive.google.com/drive/folders/1ZdSiEOncq0ZPdhtafO2GeOzrYWvJHIQO",
  folderStructure: {
    title: "Google Drive Folder Structure",
    description:
      "Follow this exact directory hierarchy inside the organizer-provided Google Drive Root folder. Replace camera operator names (e.g. Cam Haekal, Cam Fahmi) and speaker names (e.g. Ibnu, Esther) with your assigned event roster.",
    rootName: "Root",
    notes: [
      "Place all 10 Best Photos from every photographer into the single Root / Best Photos folder.",
      "Keep each camera operator's raw and edited files separated under their own Cam <Name> folder.",
      "Export final video previews into Preview / Landscape (YouTube) and Preview / Portrait (Reels / TikTok / Shorts).",
    ],
    tree: [
      {
        id: "node-best-photos",
        name: "Best Photos",
        note: "Single shared folder for 10 Best Photos ASAP",
      },
      {
        id: "node-cam-haekal",
        name: "Cam Haekal",
        note: "Example camera operator 1",
        children: [
          {
            id: "node-cam-haekal-photo",
            name: "Photo",
            children: [
              { id: "node-photo-crews", name: "Crews" },
              {
                id: "node-photo-speakers",
                name: "Speakers",
                children: [
                  { id: "node-speaker-ibnu", name: "Ibnu" },
                  { id: "node-speaker-esther", name: "Esther" },
                ],
              },
              {
                id: "node-photo-attendees",
                name: "Attendees",
                children: [
                  { id: "node-attendees-qna", name: "QnA" },
                  { id: "node-attendees-ambience", name: "Audience Ambience" },
                ],
              },
              { id: "node-photo-session", name: "Photo Session" },
            ],
          },
          {
            id: "node-cam-haekal-video",
            name: "Video",
            children: [
              { id: "node-video-interview-raw", name: "Interview Raw" },
              { id: "node-video-raw-footage", name: "Raw Footage" },
              {
                id: "node-video-preview",
                name: "Preview",
                children: [
                  { id: "node-preview-landscape", name: "Landscape (YouTube)" },
                  { id: "node-preview-portrait", name: "Portrait (Reels / TikTok / Shorts)" },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "node-cam-fahmi",
        name: "Cam Fahmi",
        note: "Example camera operator 2 (same Photo & Video structure)",
      },
    ],
  },
  contact: {
    title: "Documentation PIC & Support",
    description:
      "Need the official Google Drive upload link, speaker name/title overlays, event watermark assets, or on-site rundown updates? Reach out to the GDG Jakarta organizer team.",
    picName: "GDG Jakarta Documentation & Media Team",
    email: "info@gdgjakarta.org",
    whatsappOrPhone: "",
    instagram: "https://instagram.com/gdgjakarta",
  },
};

export const DEFAULT_CAPTURED_MOMENTS_CONTENT: CapturedMomentsContent = {
  enabled: true,
  badge: "Community Gallery",
  title: "Captured Moments",
  description: "Highlights from our meetups, hands-on workshops, study jams, and DevFest gatherings across Jakarta.",
  photos: [],
};

export const DEFAULT_ATTENDEE_COMPANIES_CONTENT: AttendeeCompaniesContent = {
  enabled: true,
  badge: "Community Reach",
  title: "Where Our Attendees Work",
  description:
    "Engineers, product builders, and tech leaders from leading Indonesian and global companies join GDG Jakarta events.",
  companies: [],
};

// ── Brand Guidelines Defaults ──────────────────────────────────────────────

export const DEFAULT_BRAND_GUIDELINES_CONTENT: BrandGuidelinesContent = {
  header: {
    badge: "GDG Jakarta Official Brand Kit",
    title: "External Brand Guidelines",
    subtitle:
      "Official guidelines for using the Google Developer Group (GDG) Jakarta name, typography, logos, colors, and co-branding assets across external and partner materials.",
    version: "Document version 1.0",
    primaryLogoLightUrl: "/brand-guidelines/primary-logo-light.svg",
    primaryLogoDarkUrl: "/brand-guidelines/primary-logo-dark.svg",
  },
  messaging: {
    title: "Brand Messaging",
    body: "Google Developer Group (GDG) is a local community for developers to connect and learn together. Anyone with an interest in technology and digital products—from beginners to experienced developers—is welcome to join. Google Developer Group (GDG) Jakarta is one of the local developer community chapters based in Jakarta. Other Google Developer Group chapters may have their own specific guidelines; therefore, please do not refer to the guidelines of other chapters when representing GDG Jakarta.",
    keyRules: [
      "Always refer to this chapter in the singular: Google Developer Group Jakarta, Google Developer Group (GDG) Jakarta, or GDG Jakarta.",
      "Do not refer to other Google Developer Group chapters' guidelines when representing GDG Jakarta.",
      "Use inclusive language welcoming developers of all experience levels—from beginners to experienced builders.",
    ],
  },
  typography: {
    title: "Brand Typeface",
    fontName: "Google Sans Flex",
    description:
      "Google Developer Group (GDG) Jakarta uses Google’s official typeface member, named Google Sans Flex. Its parent typeface is Google Sans, which has been used across Google’s products, the use of inherent members is perfectly aligned with GDG Jakarta latest messages.",
    downloadLabel: "Get typeface/font style",
    downloadUrl: "https://fonts.google.com/specimen/Google+Sans+Flex",
    stylesTitle: "Typography Styles to Use",
    styles: [
      {
        id: "style-regular",
        name: "Google Sans Flex Regular",
        weight: 400,
        description: "The most recommended and most used for body copy and headline.",
        isActive: true,
      },
      {
        id: "style-medium",
        name: "Google Sans Flex Medium",
        weight: 500,
        description:
          "The recommended variable to be used when the text is less visible in decent colored area (e.g. Red, Green, Blue, Yellow).",
        isActive: true,
      },
      {
        id: "style-semibold",
        name: "Google Sans Flex Semibold",
        weight: 600,
        description:
          "Works best for headline when the Regular variable is not contrast enough with the other object on your design.",
        isActive: true,
      },
    ],
    showGlyphMap: true,
  },
  logos: {
    title: "Logos",
    intro:
      "Our logo identity is the foundation of GDG Jakarta brand. It reflects our essence and core values, and it acts as a clear visual cue that helps community recognize and distinguish us in a crowded, competitive market.",
    disclaimer:
      "*Don’t modify every parts of the logo other than we provided below including colors, shape, text, and dimensions.",
    variants: [
      {
        id: "logo-primary",
        name: "Primary Logo",
        layoutType: "primary",
        description: "The horizontal GDG Jakarta lockup for standard light and dark backgrounds.",
        lightImageUrl: "/brand-guidelines/primary-logo-light.svg",
        darkImageUrl: "/brand-guidelines/primary-logo-dark.svg",
        downloadLabel: "Get current logo",
        downloadUrl: "/brand-guidelines/primary-logo-light.svg",
        lightDownloadUrl: "/brand-guidelines/primary-logo-light.svg",
        darkDownloadUrl: "/brand-guidelines/primary-logo-dark.svg",
        isActive: true,
      },
      {
        id: "logo-secondary",
        name: "Secondary Logo",
        layoutType: "secondary",
        description: "The two-line full chapter name lockup paired with the GDG bracket mark.",
        lightImageUrl: "/brand-guidelines/secondary-logo-light.svg",
        darkImageUrl: "/brand-guidelines/secondary-logo-dark.svg",
        downloadLabel: "Get current logo",
        downloadUrl: "/brand-guidelines/secondary-logo-light.svg",
        lightDownloadUrl: "/brand-guidelines/secondary-logo-light.svg",
        darkDownloadUrl: "/brand-guidelines/secondary-logo-dark.svg",
        isActive: true,
      },
      {
        id: "logo-tertiary",
        name: "Tertiary Logo",
        layoutType: "tertiary",
        description: "The stacked vertical full chapter name lockup for narrow or square placements.",
        lightImageUrl: "/brand-guidelines/tertiary-logo-light.svg",
        darkImageUrl: "/brand-guidelines/tertiary-logo-dark.svg",
        downloadLabel: "Get current logo",
        downloadUrl: "/brand-guidelines/tertiary-logo-light.svg",
        lightDownloadUrl: "/brand-guidelines/tertiary-logo-light.svg",
        darkDownloadUrl: "/brand-guidelines/tertiary-logo-dark.svg",
        isActive: true,
      },
    ],
    dontsTitle: "What you shouldn’t do",
    dontsIntro: "Follow the guidelines below regarding what to avoid when using the GDG Jakarta logo.",
    donts: [
      {
        id: "dont-layout",
        label: "Don’t change the layout from the original",
        exampleType: "layout",
        imageUrl: "/brand-guidelines/dont-change-layout.svg",
        isActive: true,
      },
      {
        id: "dont-contrast",
        label: "Don’t put the logo on low contrast area",
        exampleType: "low-contrast",
        imageUrl: "/brand-guidelines/dont-low-contrast.svg",
        isActive: true,
      },
    ],
  },
  colors: {
    title: "Colors",
    intro:
      "Our primary colors are natural tones: Dark Gray and White. In addition, we incorporate Google’s core colors—Red, Green, Blue, and Yellow—which must be used by both our team and yours. Supporting colors consist of variations of these hues with lower saturation levels. Please refer to the list of colors below.",
    groups: [
      {
        id: "core-colors",
        name: "Core Colors",
        description: "Primary Google Developer Group accent colors used across digital and print materials.",
        swatches: [
          { id: "core-red", name: "Core Red", hex: "#EA4335", textTone: "light" },
          { id: "core-green", name: "Core Green", hex: "#34A853", textTone: "light" },
          { id: "core-yellow", name: "Core Yellow", hex: "#F9AB00", textTone: "dark" },
          { id: "core-blue", name: "Core Blue", hex: "#4285F4", textTone: "light" },
        ],
      },
      {
        id: "halftones",
        name: "Supporting — Halftones",
        description: "Bright halftone variations for illustrations, highlights, and energetic graphics.",
        swatches: [
          { id: "half-red", name: "Halftone Red", hex: "#FF7DAF", textTone: "dark" },
          { id: "half-green", name: "Halftone Green", hex: "#5CDB6D", textTone: "dark" },
          { id: "half-yellow", name: "Halftone Yellow", hex: "#FFD427", textTone: "dark" },
          { id: "half-blue", name: "Halftone Blue", hex: "#57CAFF", textTone: "dark" },
        ],
      },
      {
        id: "pastels",
        name: "Supporting — Pastels",
        description: "Lower-saturation pastel tints for soft backgrounds, badges, and supporting surfaces.",
        swatches: [
          { id: "pastel-red", name: "Pastel Red", hex: "#F8D8D8", textTone: "dark" },
          { id: "pastel-green", name: "Pastel Green", hex: "#CCF6C5", textTone: "dark" },
          { id: "pastel-yellow", name: "Pastel Yellow", hex: "#FFE7A5", textTone: "dark" },
          { id: "pastel-blue", name: "Pastel Blue", hex: "#C3ECF6", textTone: "dark" },
        ],
      },
      {
        id: "neutrals",
        name: "Primary Neutrals",
        description: "Natural Dark Gray and Off White tones forming the foundation of the visual system.",
        swatches: [
          { id: "neutral-dark", name: "Dark Gray", hex: "#121212", textTone: "light" },
          { id: "neutral-white", name: "Off White", hex: "#FEFEFE", textTone: "dark" },
        ],
      },
    ],
  },
  coBranding: {
    title: "Co-Branding",
    intro:
      "Co-branding is when sponsor or brand collaborator looking for how to arrange their identity mark with GDG Jakarta’s. Below is the recommended structure and layout from our team to achieve the most efficient output.",
    clearspaceTitle: "Co-Branding Clearspace",
    lockups: [
      {
        id: "lockup-horizontal",
        title: "Horizontal lockup suggestion",
        description: "Use the width of the GDG bracket mark as the minimum clearspace between partner marks.",
        imageUrl: "/brand-guidelines/cobranding-horizontal.svg",
        isActive: true,
      },
      {
        id: "lockup-vertical",
        title: "Vertical lockup suggestion",
        description: "Maintain one bracket-mark height of clearspace above and below the GDG Jakarta lockup.",
        imageUrl: "/brand-guidelines/cobranding-vertical.svg",
        isActive: true,
      },
    ],
  },
  legal: {
    title: "Legal & Regulatory Brand Guidelines",
    paragraphs: [
      "This document is designed to assist your team in the proper use of our name, brand, and trademarks across public-facing materials, such as merchandise, press releases, and social media posts. The Google Developer Group (GDG) Jakarta brand and trademarks are valuable assets that must be used correctly and only as permitted. Other Google Developer Group chapters may have their own specific guidelines; therefore, please do not refer to those other chapters when representing GDG Jakarta.",
      "You may have an agreement with Google Developer Group (GDG) Jakarta that refers to these guidelines or other guidelines. If you have a written agreement with us that provides any terms that are additional to or inconsistent with these guidelines, the additional or inconsistent terms in that agreement control. You should not use Google Developer Group (GDG) Jakarta’s marks unless you have a written approval from or agreement with Google Developer Group (GDG) Jakarta, except when fair uses are permitted and follow these guidelines. These guidelines merely provide examples and are not exhaustive. Google Developer Group (GDG) Jakarta reserves all rights to decline uses of its name and marks and to take actions to protect its trademark rights, regardless of these guidelines.",
    ],
  },
  contact: {
    heading: "Thank you!",
    label: "Contact & support:",
    email: "hello@gdgjakarta.com",
    note: "Questions about logo usage, co-branding approvals, or press assets? Reach out to our organizer team.",
  },
};
