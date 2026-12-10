-- Requests for quotation: SmartBook invites several suppliers to price the same books,
-- compares the answers per book and turns the chosen ones into purchase orders.
CREATE TABLE "rfqs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rfq_number" VARCHAR(40) NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    "response_deadline" TIMESTAMPTZ(6) NOT NULL,
    "note" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "awarded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT "rfqs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "rfqs_rfq_number_key" ON "rfqs"("rfq_number");
CREATE INDEX "idx_rfqs_status_created" ON "rfqs"("status", "created_at");

CREATE TABLE "rfq_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rfq_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "purchase_request_id" UUID,
    "purchase_order_id" UUID,
    CONSTRAINT "rfq_items_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "rfq_items_rfq_id_variant_id_key" ON "rfq_items"("rfq_id", "variant_id");
CREATE INDEX "idx_rfq_items_purchase_request" ON "rfq_items"("purchase_request_id");

CREATE TABLE "rfq_suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rfq_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'INVITED',
    "decline_reason" TEXT,
    "responded_at" TIMESTAMPTZ(6),
    "email_sent_at" TIMESTAMPTZ(6),
    "email_error" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT "rfq_suppliers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "rfq_suppliers_rfq_id_supplier_id_key" ON "rfq_suppliers"("rfq_id", "supplier_id");
CREATE INDEX "idx_rfq_suppliers_supplier" ON "rfq_suppliers"("supplier_id");

CREATE TABLE "rfq_quotes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rfq_item_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "unit_cost" DECIMAL(12,2) NOT NULL,
    "available_qty" INTEGER NOT NULL,
    "lead_time_days" INTEGER,
    "valid_until" DATE,
    "note" TEXT,
    "awarded" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT "rfq_quotes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "rfq_quotes_rfq_item_id_supplier_id_key" ON "rfq_quotes"("rfq_item_id", "supplier_id");

ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "rfq_items" ADD CONSTRAINT "rfq_items_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "rfq_items" ADD CONSTRAINT "rfq_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "book_variants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "rfq_items" ADD CONSTRAINT "rfq_items_purchase_request_id_fkey" FOREIGN KEY ("purchase_request_id") REFERENCES "purchase_requests"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "rfq_items" ADD CONSTRAINT "rfq_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "rfq_suppliers" ADD CONSTRAINT "rfq_suppliers_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "rfq_suppliers" ADD CONSTRAINT "rfq_suppliers_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_rfq_item_id_fkey" FOREIGN KEY ("rfq_item_id") REFERENCES "rfq_items"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
