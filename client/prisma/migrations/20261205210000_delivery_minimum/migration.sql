-- The minimum order moves from each product (in its unit, for any order) to
-- the farmer (in pesos, for delivery only): units can't be added up across
-- a cart, and pickup orders need no minimum.
ALTER TABLE "User" ADD COLUMN "deliveryMinimum" DECIMAL(10,2);
ALTER TABLE "Product" DROP COLUMN "minOrder";
