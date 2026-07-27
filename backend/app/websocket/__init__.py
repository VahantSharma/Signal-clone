"""
WebSocket package — protocol, connection management, and handler.

This package implements the real-time WebSocket layer for the Signal clone.

Architecture:
  - events.py:       Typed Pydantic models for every event (the protocol contract)
  - connection_manager.py: Multi-device connection tracking with grace period
  - handler.py:      /ws endpoint with auth gate and event dispatch loop
"""
