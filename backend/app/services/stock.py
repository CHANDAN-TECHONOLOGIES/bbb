"""Stock helpers: inventory is decremented exactly once when an order is
released to the business ('placed') and restored if the order is cancelled."""
import json

from sqlalchemy.orm import Session

from app.models.models import CatalogItem, Order


def deduct_stock(db: Session, order: Order):
    if order.stock_deducted:
        return
    for line in json.loads(order.items_json or "[]"):
        ci = db.get(CatalogItem, line.get("catalog_item_id", ""))
        if ci and ci.stock is not None:
            ci.stock = max(0, ci.stock - int(line.get("qty", 1)))
    order.stock_deducted = True


def restock(db: Session, order: Order):
    """Return deducted stock (order cancelled before completion)."""
    if not order.stock_deducted or order.status != "cancelled":
        return
    for line in json.loads(order.items_json or "[]"):
        ci = db.get(CatalogItem, line.get("catalog_item_id", ""))
        if ci and ci.stock is not None:
            ci.stock += int(line.get("qty", 1))
    order.stock_deducted = False
