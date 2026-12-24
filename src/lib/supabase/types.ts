export type Json = string | number | boolean | null | {
  [key: string]: Json | undefined
} | Json[]

export interface Database {
  public: {
    Tables: {
      feedback: {
        Relationships: []
        Row: FeedbackRow
        Insert: Pick<FeedbackRow, "user_id" | "subject" | "message" | "schedule_id">
        Update: Partial<Pick<FeedbackRow, "reply" | "status" | "updated_at">>
      }
      review_replies: {
        Relationships: [{
          foreignKeyName: "review_replies_review_id_fkey"
          columns: ["review_id"]
          isOneToOne: true
          referencedRelation: "reviews"
          referencedColumns: ["id"]
        }]
        Row: ReviewReply
        Insert: ReviewReply
        Update: Partial<ReviewReply>
      }
      profiles: {
        Relationships: []
        Row: {
          id: string

          display_name: string

          email: string | null

          avatar_url: string | null

          bio: string | null

          phone: string | null

          level: string

          points: number

          badges: Json

          created_at: string

          updated_at: string

          location_name?: string | null

          latitude?: number | null

          longitude?: number | null
        }

        Insert: {
          id: string

          display_name: string

          email?: string | null

          avatar_url?: string | null

          bio?: string | null

          phone?: string | null

          level?: string

          points?: number

          badges?: Json

          created_at?: string

          updated_at?: string

          location_name?: string | null

          latitude?: number | null

          longitude?: number | null
        }

        Update: {
          id?: string

          display_name?: string

          email?: string | null

          avatar_url?: string | null

          bio?: string | null

          phone?: string | null

          level?: string

          points?: number

          badges?: Json

          created_at?: string

          updated_at?: string

          location_name?: string | null

          latitude?: number | null

          longitude?: number | null
        }
      }

      categories: {
        Relationships: []
        Row: {
          id: string

          name: string

          icon: string | null

          description: string | null

          display_order: number

          created_at: string
        }

        Insert: {
          id: string

          name: string

          icon?: string | null

          description?: string | null

          display_order?: number

          created_at?: string
        }

        Update: {
          id?: string

          name?: string

          icon?: string | null

          description?: string | null

          display_order?: number

          created_at?: string
        }
      }

      places: {
        Relationships: []
        Row: {
          id: string

          name: string

          image: string

          cover_image: string | null

          rating: number

          review_count: number

          address: string

          district: string

          city: string

          category_id: string | null

          badge: string | null

          badge_color: string | null

          price_range: string | null

          hours: string | null

          phone: string | null

          story: string | null

          tags: string[]

          amenities: Json

          menu_items: Json

          latitude: number | null

          longitude: number | null

          is_featured: boolean

          created_at: string

          updated_at: string
        }

        Insert: {
          id: string

          name: string

          image: string

          cover_image?: string | null

          rating?: number

          review_count?: number

          address: string

          district: string

          city?: string

          category_id?: string | null

          badge?: string | null

          badge_color?: string | null

          price_range?: string | null

          hours?: string | null

          phone?: string | null

          story?: string | null

          tags?: string[]

          amenities?: Json

          menu_items?: Json

          latitude?: number | null

          longitude?: number | null

          is_featured?: boolean

          created_at?: string

          updated_at?: string
        }

        Update: {
          id?: string

          name?: string

          image?: string

          cover_image?: string | null

          rating?: number

          review_count?: number

          address?: string

          district?: string

          city?: string

          category_id?: string | null

          badge?: string | null

          badge_color?: string | null

          price_range?: string | null

          hours?: string | null

          phone?: string | null

          story?: string | null

          tags?: string[]

          amenities?: Json

          menu_items?: Json

          latitude?: number | null

          longitude?: number | null

          is_featured?: boolean

          created_at?: string

          updated_at?: string
        }
      }

      articles: {
        Relationships: []
        Row: {
          id: string

          slug: string

          title: string

          excerpt: string

          content: string[]

          quote_text: string | null

          quote_author: string | null

          cover_image: string

          gallery?: string[] | null

          category: "review" | "culture" | "guide" | "couple"

          category_label: string

          tags: string[]

          author_name: string

          author_avatar: string

          author_role: string

          published_at: string

          read_time: string

          related_place_id: string | null

          views: number

          likes: number

          is_featured: boolean

          created_at: string

          updated_at: string

          recommended_dish?: string | null

          cost_per_person?: string | null

          user_id?: string | null
        }

        Insert: {
          id: string

          slug: string

          title: string

          excerpt: string

          content: string[]

          quote_text?: string | null

          quote_author?: string | null

          cover_image: string

          gallery?: string[] | null

          category: "review" | "culture" | "guide" | "couple"

          category_label: string

          tags?: string[]

          author_name: string

          author_avatar: string

          author_role?: string

          published_at?: string

          read_time?: string

          related_place_id?: string | null

          views?: number

          likes?: number

          is_featured?: boolean

          created_at?: string

          updated_at?: string

          recommended_dish?: string | null

          cost_per_person?: string | null

          user_id?: string | null
        }

        Update: {
          id?: string

          slug?: string

          title?: string

          excerpt?: string

          content?: string[]

          quote_text?: string | null

          quote_author?: string | null

          cover_image?: string

          gallery?: string[] | null

          category?: "review" | "culture" | "guide" | "couple"

          category_label?: string

          tags?: string[]

          author_name?: string

          author_avatar?: string

          author_role?: string

          published_at?: string

          read_time?: string

          related_place_id?: string | null

          views?: number

          likes?: number

          is_featured?: boolean

          created_at?: string

          updated_at?: string

          recommended_dish?: string | null

          cost_per_person?: string | null

          user_id?: string | null
        }
      }

      reviews: {
        Relationships: [{
          foreignKeyName: "reviews_place_id_fkey"
          columns: ["place_id"]
          isOneToOne: false
          referencedRelation: "places"
          referencedColumns: ["id"]
        }]
        Row: {
          id: string

          place_id: string

          user_id: string | null

          author_name: string

          author_avatar: string | null

          rating: number

          comment: string

          created_at: string
        }

        Insert: {
          id?: string

          place_id: string

          user_id?: string | null

          author_name: string

          author_avatar?: string | null

          rating: number

          comment: string

          created_at?: string
        }

        Update: {
          id?: string

          place_id?: string

          user_id?: string | null

          author_name?: string

          author_avatar?: string | null

          rating?: number

          comment?: string

          created_at?: string
        }
      }

      itineraries: {
        Row: {
          id: string
          user_id: string
          title: string
          description: string | null
          start_date: string | null
          end_date: string | null
          is_default: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          description?: string | null
          start_date?: string | null
          end_date?: string | null
          is_default?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          description?: string | null
          start_date?: string | null
          end_date?: string | null
          is_default?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "itineraries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }

      schedules: {
        Row: {
          id: string

          user_id: string | null

          place_id: string

          itinerary_id: string | null

          scheduled_date: string

          time_slot: string

          party_size: number

          status: "confirmed" | "pending" | "completed" | "cancelled"

          notes: string | null

          created_at: string

          updated_at: string
        }

        Insert: {
          id?: string

          user_id?: string | null

          place_id: string

          itinerary_id?: string | null

          scheduled_date?: string

          time_slot?: string

          party_size?: number

          status?: "confirmed" | "pending" | "completed" | "cancelled"

          notes?: string | null

          created_at?: string

          updated_at?: string
        }

        Update: {
          id?: string

          user_id?: string | null

          place_id?: string

          itinerary_id?: string | null

          scheduled_date?: string

          time_slot?: string

          party_size?: number

          status?: "confirmed" | "pending" | "completed" | "cancelled"

          notes?: string | null

          created_at?: string

          updated_at?: string
        }

        Relationships: [
          {
            foreignKeyName: "schedules_itinerary_id_fkey"
            columns: ["itinerary_id"]
            isOneToOne: false
            referencedRelation: "itineraries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          }
        ]
      }

      favorites: {
        Relationships: []
        Row: {
          id: string

          user_id: string

          place_id: string

          created_at: string
        }

        Insert: {
          id?: string

          user_id: string

          place_id: string

          created_at?: string
        }

        Update: {
          id?: string

          user_id?: string

          place_id?: string

          created_at?: string
        }
      }
      couples: {
        Relationships: []
        Row: {
          id: string
          user_1: string
          user_2: string
          anniversary_date: string
          nickname_1: string | null
          nickname_2: string | null
          status: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_1: string
          user_2: string
          anniversary_date?: string
          nickname_1?: string | null
          nickname_2?: string | null
          status?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_1?: string
          user_2?: string
          anniversary_date?: string
          nickname_1?: string | null
          nickname_2?: string | null
          status?: string
          created_at?: string
          updated_at?: string
        }
      }
      couple_requests: {
        Relationships: []
        Row: {
          id: string
          sender_id: string
          receiver_id: string
          status: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          sender_id: string
          receiver_id: string
          status?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          sender_id?: string
          receiver_id?: string
          status?: string
          created_at?: string
          updated_at?: string
        }
      }
    }

    Views: { [_ in never]: never }

    Functions: { [_ in never]: never }

    Enums: {
      article_category_enum: "review" | "culture" | "guide" | "couple"

      schedule_status_enum: "confirmed" | "pending" | "completed" | "cancelled"
    }

    CompositeTypes: { [_ in never]: never }
  }
}

export type PlaceRow = Database["public"]["Tables"]["places"]["Row"]

export type ArticleRow = Database["public"]["Tables"]["articles"]["Row"]

export type ReviewRow = Database["public"]["Tables"]["reviews"]["Row"]

export type ScheduleRow = Database["public"]["Tables"]["schedules"]["Row"]

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"]

export type FavoriteRow = Database["public"]["Tables"]["favorites"]["Row"]

export type CategoryRow = Database["public"]["Tables"]["categories"]["Row"]

export type CoupleRow = Database["public"]["Tables"]["couples"]["Row"]

export type CoupleRequestRow = Database["public"]["Tables"]["couple_requests"]["Row"]

export type ItineraryRow = Database["public"]["Tables"]["itineraries"]["Row"]
export type ItineraryInsert = Database["public"]["Tables"]["itineraries"]["Insert"]
export type ItineraryUpdate = Database["public"]["Tables"]["itineraries"]["Update"]

export type FeedbackRow = {
  id: string
  user_id: string
  subject: string
  message: string
  schedule_id: string | null
  status: "open" | "processing" | "resolved"
  reply: string | null
  created_at: string
  updated_at: string
}

export type ReviewReply = { review_id: string; reply: string; updated_at: string }
