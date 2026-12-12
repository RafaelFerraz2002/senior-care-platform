CREATE TABLE "organizacoes" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"nome" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organizacoes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "organizacao_propria" ON "organizacoes" AS PERMISSIVE FOR SELECT TO "app" USING ("organizacoes"."id" = (SELECT organizacao_atual()));