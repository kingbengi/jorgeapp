from rest_framework.pagination import PageNumberPagination


class PaginacionOpcional(PageNumberPagination):
    """Pagina solo cuando el cliente pide `?page=`; por defecto mantiene la
    respuesta plana para no romper a los consumidores existentes."""

    page_size = 100
    page_size_query_param = "page_size"
    max_page_size = 500

    def paginate_queryset(self, queryset, request, view=None):
        if "page" not in request.query_params and "page_size" not in request.query_params:
            return None
        return super().paginate_queryset(queryset, request, view=view)
