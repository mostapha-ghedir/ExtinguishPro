from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from ..database import Base

class EventLog(Base):
    __tablename__ = "event_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, default=datetime.now, nullable=False)
    category = Column(String(50), nullable=False)
    event_type = Column(String(50), nullable=False)
    message = Column(Text, nullable=False)
    event_metadata = Column(Text, nullable=True)
    related_id = Column(Integer, nullable=True)

    def __repr__(self):
        return f"<EventLog(id={self.id}, category='{self.category}', type='{self.event_type}')>"
