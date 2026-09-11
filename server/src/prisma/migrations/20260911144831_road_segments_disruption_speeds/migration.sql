-- DropIndex
DROP INDEX "idx_alerts_geom";

-- DropIndex
DROP INDEX "idx_road_nodes_geom";

-- DropIndex
DROP INDEX "idx_road_segments_geom";

-- DropIndex
DROP INDEX "transport_facilities_geom_idx";

-- AlterTable
ALTER TABLE "notifications" ALTER COLUMN "read_at" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "road_nodes" ALTER COLUMN "node_id" DROP DEFAULT;
DROP SEQUENCE "road_nodes_node_id_seq";

-- AlterTable
ALTER TABLE "road_segments" ADD COLUMN     "base_speed" DECIMAL(5,2),
ADD COLUMN     "current_speed" DECIMAL(5,2);

-- AlterTable
CREATE SEQUENCE transport_facilities_transport_id_seq;
ALTER TABLE "transport_facilities" ALTER COLUMN "transport_id" SET DEFAULT nextval('transport_facilities_transport_id_seq');
ALTER SEQUENCE transport_facilities_transport_id_seq OWNED BY "transport_facilities"."transport_id";
