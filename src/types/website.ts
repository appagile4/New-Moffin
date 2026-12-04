export type InquiryStatus = "new" | "contacted" | "qualified" | "closed";
export type BlogPostStatus = "draft" | "published" | "archived";
export type ReviewStatus = "pending" | "approved" | "rejected";

export interface WebsiteSettingsRecord {
  id: string;
  instagramUrl: string;
  threadsUrl: string;
  linkedinUrl: string;
  facebookUrl: string;
  twitterUrl: string;
  supportPhone: string;
  supportEmail: string;
  officeLocation: string;
  appBuildFileName?: string | null;
  appBuildOriginalName?: string | null;
  appBuildVersion?: string | null;
  appBuildSizeBytes?: number | null;
  appBuildMimeType?: string | null;
  appBuildNotes?: string | null;
  appBuildUploadedAt?: string | null;
  appBuildAvailable?: boolean;
  updatedBy?: string | null;
  updatedAt: string;
}

export interface WebsiteInquiryRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  company: string;
  industry: string;
  country: string;
  selectedProducts: string[];
  monthlyVolume: string;
  notes: string;
  sourcePage: string;
  status: InquiryStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BloggerAccountRecord {
  id: string;
  name: string;
  email: string;
  bio: string;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdByAdminId?: string | null;
  createdAt: string;
  updatedAt: string;
  postCount?: number;
}

export interface BlogPostRecord {
  id: string;
  authorId?: string | null;
  authorName: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
  coverImage: string;
  readTime: string;
  status: BlogPostStatus;
  publishedAt?: string | null;
  metaTitle: string;
  metaDescription: string;
  focusKeyword: string;
  metaKeywords: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  noIndex: boolean;
  viewsCount: number;
  createdAt: string;
  updatedAt: string;
  author?: {
    id: string;
    name: string;
    email: string;
  } | null;
  reviews?: WebsiteReviewRecord[];
}

export interface WebsiteReviewRecord {
  id: string;
  reviewerName: string;
  companyName: string;
  roleOrLocation: string;
  rating: number;
  quote: string;
  reviewType: "customer_story" | "article_review" | string;
  blogPostId?: string | null;
  status: ReviewStatus;
  bloggerNote: string;
  reviewedById?: string | null;
  reviewedByRole?: string | null;
  reviewedAt?: string | null;
  displayDate: string;
  createdAt: string;
  updatedAt: string;
  blogPost?: {
    id: string;
    title: string;
    slug: string;
  } | null;
}

export interface PublicWebsiteBundleResponse {
  settings: WebsiteSettingsRecord | null;
  blogs: BlogPostRecord[];
  reviews: WebsiteReviewRecord[];
}

export interface WebsiteOverviewResponse {
  settings: WebsiteSettingsRecord | null;
  inquiries: WebsiteInquiryRecord[];
  bloggers: BloggerAccountRecord[];
  blogs: BlogPostRecord[];
  reviews: WebsiteReviewRecord[];
  summary: {
    totalInquiries: number;
    newInquiries: number;
    totalBloggers: number;
    activeBloggers: number;
    totalBlogs: number;
    publishedBlogs: number;
    pendingReviews: number;
  };
}

export interface BloggerDashboardResponse {
  blogger: BloggerAccountRecord;
  posts: BlogPostRecord[];
  reviews: WebsiteReviewRecord[];
  stats: {
    totalPosts: number;
    publishedPosts: number;
    draftPosts: number;
    totalReviews: number;
    pendingReviews: number;
    approvedReviews: number;
  };
}
