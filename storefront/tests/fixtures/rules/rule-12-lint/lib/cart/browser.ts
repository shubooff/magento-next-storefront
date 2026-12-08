import { magento } from "@/lib/magento/magento";
import { fetchCart } from "./operations";

export const client = [magento, fetchCart];
