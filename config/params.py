"""Utilidades para convertir parámetros de querystring sin provocar 500."""


def id_o_none(valor):
    try:
        return int(valor)
    except (TypeError, ValueError):
        return None


def fecha_o_none(valor):
    from django.utils.dateparse import parse_date

    return parse_date(valor) if valor else None
