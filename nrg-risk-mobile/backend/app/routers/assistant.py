import logging

logger = logging.getLogger(__name__)

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.assistant_service import run_assistant
from app.database import get_db
from app.models import ChatConversation, ChatMessage, User
from app.routers.auth import get_current_user
from app.schemas import (
    AssistantChatRequest,
    AssistantChatResponse,
    ChatConversationResponse,
)


router = APIRouter(
    prefix="/assistant",
    tags=["Assistant"],
)


@router.post("/chat", response_model=AssistantChatResponse)
def chat(
    payload: AssistantChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = None

    if payload.conversation_id is not None:
        conversation = db.scalar(
            select(ChatConversation).where(
                ChatConversation.id == payload.conversation_id,
                ChatConversation.user_id == current_user.id,
            )
        )

        if conversation is None:
            raise HTTPException(
                status_code=404,
                detail="Conversation not found",
            )

    else:
        conversation = ChatConversation(
            user_id=current_user.id,
            title=payload.message[:50],
        )
        db.add(conversation)
        db.flush()

    previous_messages = db.scalars(
        select(ChatMessage)
        .where(
            ChatMessage.conversation_id == conversation.id
        )
        .order_by(ChatMessage.created_at.desc())
        .limit(10)
    ).all()

    history = [
        {
            "role": item.role,
            "content": item.content,
        }
        for item in reversed(previous_messages)
    ]

    try:
        answer = run_assistant(
            db=db,
            user_message=payload.message,
            history=history,
        )

        db.add_all([
            ChatMessage(
                conversation_id=conversation.id,
                role="user",
                content=payload.message,
            ),
            ChatMessage(
                conversation_id=conversation.id,
                role="assistant",
                content=answer,
            ),
        ])

        conversation.updated_at = datetime.utcnow()

        db.commit()
        db.refresh(conversation)

        return AssistantChatResponse(
            conversation_id=conversation.id,
            message=answer,
            title=conversation.title,
        )

    except Exception as e:
        db.rollback()

        logger.exception("AI Assistant error: %s", str(e))

        raise HTTPException(
            status_code=502,
            detail="AI Assistant could not process the request",
        )


@router.get(
    "/history",
    response_model=list[ChatConversationResponse],
)
def get_chat_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversations = db.scalars(
        select(ChatConversation)
        .where(ChatConversation.user_id == current_user.id)
        .order_by(ChatConversation.updated_at.desc())
    ).all()

    return conversations


@router.get("/history/{conversation_id}")
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = db.scalar(
        select(ChatConversation).where(
            ChatConversation.id == conversation_id,
            ChatConversation.user_id == current_user.id,
        )
    )

    if conversation is None:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found",
        )

    messages = db.scalars(
        select(ChatMessage)
        .where(
            ChatMessage.conversation_id == conversation.id
        )
        .order_by(ChatMessage.created_at.asc())
    ).all()

    return {
        "id": conversation.id,
        "title": conversation.title,
        "created_at": conversation.created_at,
        "updated_at": conversation.updated_at,
        "messages": [
            {
                "id": item.id,
                "role": item.role,
                "content": item.content,
                "created_at": item.created_at,
            }
            for item in messages
        ],
    }
