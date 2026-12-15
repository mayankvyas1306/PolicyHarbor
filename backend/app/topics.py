from enum import Enum


class Topic(str, Enum):
    RETURNS = "returns"
    DELIVERY = "delivery"
    WARRANTY = "warranty"
    PAYMENTS = "payments"
